# M8–M9 — สลับเส้นทางด้วย Metric และ Auto Failover

M8 ให้กด **ตั้งเป็นเส้นหลัก** (Manual Switch) เพื่อให้ connection ใหม่ออกทางการ์ดที่เลือก ส่วน M9 คือ Auto Failover: เลือกเส้นหลัก (preferred) กับเส้นสำรอง (backup) แล้วแอปสลับเองตามผลตรวจ Internet ของ [M5](m5-walkthrough-th.md) ทั้งสองอย่างแก้แค่ **Interface Metric** ของ IPv4 ไม่ได้ปิดการ์ดหรือแก้ route ตรงๆ และมีผลกับ connection ใหม่เท่านั้น รายละเอียดการออกแบบและผลทดสอบจริงอยู่ที่ [M8](../design/m8-design-th.md) และ [M9](../design/m9-design-th.md)

## Windows เลือกเส้นทางอย่างไร

เส้นทางที่ชนะคือเส้นที่ **effective metric = route metric + interface metric** ต่ำสุด `plan::effective()` ก็คิดสูตรนี้ตรงๆ เช่น Wi-Fi 10+10 = 20 ชนะ Ethernet 50+50 = 100 เราแก้ได้สะดวกแค่ฝั่ง interface metric จึง "ดัน" การ์ดที่ไม่เลือกให้สูงขึ้นแทนที่จะลดการ์ดที่เลือก (`MARGIN = 50` กันเสมอกัน และเพดาน `METRIC_MAX = 9999`) ถ้าต้องใช้เกินเพดานจะปฏิเสธทั้งแผน ไม่แก้ครึ่งๆ กลางๆ

หลังแก้ ห้ามเชื่อว่าสำเร็จเพราะ API ไม่ error: `main.rs` มี `wait_winner()` เรียก `GetBestRoute2` (ผ่าน `win::best_ipv4_route`) ถามว่า Windows เลือกการ์ดไหนไปยังปลายทางสาธารณะจริง วนเช็คสูงสุด 8 ครั้งห่างกัน 200 ms เพราะ route table อัปเดตช้ากว่าตอน Set ฝั่ง Node (`route-control.ts`, `auto-service.ts`) ก็อ่านสถานะซ้ำอีกชั้นก่อนบอกว่าผ่าน

## ค่า Metric ที่ตั้งเป็น runtime ไม่ใช่ถาวร

`win::apply()` อ่านแถวด้วย `GetIpInterfaceEntry` แก้ `UseAutomaticMetric` กับ `Metric` แล้วเรียก `SetIpInterfaceEntry` ตามที่ [M9 design](../design/m9-design-th.md) (หัวข้อ baseline ที่ Helper คืนเป็นค่า runtime) บันทึกไว้ คำสั่งนี้แก้เฉพาะค่าที่ใช้งานอยู่ (ActiveStore) ไม่เขียน PersistentStore ดังนั้น "คืน baseline" แปลว่าคืนค่าที่เห็นก่อนแก้ ไม่ใช่ค่าที่ผู้ใช้ตั้งถาวร บนเครื่องทดสอบ หลัง reboot Windows กลับไปใช้ automatic metric (45/25) แม้ PersistentStore ยังรายงาน manual 10/50 สาเหตุที่ค่านี้เปลี่ยนยังไม่ยืนยัน จึงห้ามเอา "ค่าเดิมกลับมาแล้ว" ไปสรุปว่าหลัง reboot จะเหมือนเดิม

## ทำไมต้องมี Helper ที่ยกสิทธิ์แยก

การแก้ metric ต้องใช้ Administrator แต่เราไม่รัน Electron ทั้งแอปเป็น Admin เพราะ renderer, UI และ network probe จะได้สิทธิ์เกินจำเป็นไปด้วย จึงแยก `metric-helper` ออกมา (กติกาโปรเจกต์ใน `AGENTS.md`) ถ้าไม่ผ่าน UAC ก็ไม่มีสิทธิ์แก้อะไร

- **M8**: `defaultRunElevated()` ใน `route-control.ts` สั่ง PowerShell ให้ `Process.Start` ด้วย `Verb = 'runas'` (UAC) ผู้ใช้กด No ได้ exit 1223 = `UAC_CANCELLED` ส่วนหมดเวลาคือ `UAC_TIMEOUT` Helper รับแค่ GUID ที่ผ่าน `canon_guid` แล้วทำงานครั้งเดียวจบ
- **M9**: `auto-helper.ts` สั่ง Rust bridge ที่ไม่ยกสิทธิ์ แล้ว bridge เรียก `ShellExecuteExW` verb `runas` (`auto_native::elevate`) เปิด Elevated Helper ค้างไว้ตลอด session จึงขอ UAC ครั้งเดียวตอนเปิด ไม่เด้งตอนเน็ตล่ม
- **Protected install**: ก่อนเริ่ม `protected_install()` บังคับให้ exe อยู่ใต้ Program Files แล้วไล่ audit ทุก ancestor ว่าไม่ใช่ reparse point, owner เป็น Administrators/SYSTEM และไม่มี ACE ที่ให้ user ปกติเขียนได้ เพราะ hash อย่างเดียวกันไม่ได้ถ้าโฟลเดอร์ยังเขียนทับได้ รุ่น dev ที่ผู้ใช้เขียนได้จึงเปิด Auto จริงไม่ได้
- **Authenticated pipe**: ใช้ named pipe สองเส้น (`-in` รับคำสั่ง, `-out` ส่งผล) เพื่อไม่ให้ read ที่ค้างบล็อกการตอบ DACL เปิดสิทธิ์เฉพาะ Administrators, SYSTEM และ logon SID ของ session โดยตัด `FILE_CREATE_PIPE_INSTANCE` ออก `accept()` เทียบ PID ของ client ที่ OS รายงาน `validate_owner()` เทียบ path ของ exe และ logon SID และทุก request ต้องมี session + sequence ที่เพิ่มขึ้น ไม่ตรงก็ตัด session ทิ้ง
- **Machine-wide lock**: `RouteLock` เป็น mutex `Global\TwinEther.RouteControl.v1` ทั้ง Auto และ M8 `set-primary`/`restore` ใช้ร่วมกัน จึงมี writer ได้ทีละตัวจริงที่ฝั่ง Helper (ถ้าซ้ำได้ `AUTO_SESSION_ACTIVE`)

## Ledger: บันทึกก่อนแก้ กู้ได้แม้ถูก kill

กฎเหล็กคือ **จด before-image ลงดิสก์ก่อน Set เสมอ** M8 ใช้ `state.rs` (version 1, `save_new` เขียน temp แล้ว rename และปฏิเสธถ้ามีไฟล์ค้างอยู่) M9 ใช้ `Ledger` version 2 ใน `%ProgramData%\TwinEther\state.json` ไฟล์เดียวกัน เก็บ `baseline`, `applied` และ `transaction { before, intended }` ใน `write_rows()` ลำดับคือ อ่านค่า → เช็คว่ายังเป็นของเรา (ไม่ใช่ `EXTERNAL_CHANGE`) → `persist()` แบบ `sync_all` + rename → ค่อย Set ทีละการ์ด → อ่านกลับเทียบ ถ้า persist ไม่ได้จะไม่มีการเขียนค่าใดเลย (มีเทสยืนยัน)

`restore_to()` คืนเฉพาะแถวที่ค่าปัจจุบันตรงกับ `applied` หรือ before/intended ของ transaction ค้าง ถ้าผู้ใช้หรือ Windows เปลี่ยนค่าเอง จะได้ `RECOVERY_CONFLICT` เก็บไฟล์ไว้ ไม่ทับ ถ้า Helper ถูก kill ไฟล์ยังอยู่ พอเปิดแอปใหม่จะเห็นสถานะค้างแล้วกู้ผ่านปุ่มและ UAC (`auto-restore`) แอปไม่ resume Auto เอง ส่วนกรณี owner ตายหรือ heartbeat หาย Helper คืน baseline เองก่อนออก (`OWNER_LOST`)

## M9: สองแผนจาก baseline ที่ไม่เปลี่ยน

`auto_plan::plan()` คำนวณจาก `baseline` ที่จดตอน commit เสมอ ไม่ใช่จากค่าที่ยกไว้รอบก่อน เส้นที่เป็นเป้าหมายได้ metric เดิม อีกเส้นได้ `max(baseline, goal − routeMetric)` โดย `goal = baseline ของเป้าหมาย + route metric + 50` และตั้ง `automatic = false` ทั้งคู่เพื่อคุมค่าให้แน่ ตัวอย่างในเทส: Wi-Fi 10+10, Ethernet 50+50 → เป้าหมาย Ethernet ได้ Wi-Fi 140 / Ethernet 50 สลับกลับได้ 10 / 50 วนครบ 100 รอบค่าไม่ไต่ ถ้ามีการ์ดที่สามชนะได้จะปฏิเสธด้วย `OTHER_INTERFACE_WINS`

## ใครตัดสินใจสลับ และสลับแล้วตรวจอย่างไร

`AutoFailoverPolicy` ใน `auto-failover.ts` เป็น pure class ไม่ยุ่งกับ OS ใช้เวลา monotonic ที่ส่งเข้ามา ตัวเลขทั้งหมดเป็นค่าเริ่มต้นทดสอบ ไม่ใช่ SLA

- **สำรองต้อง healthy ก่อน**: success ≥ 2 ครั้ง ห่างรวม ≥ 10 วินาที และผลต้องไม่เก่าเกิน TTL 45 วินาที
- **failed ต้องนิ่ง**: `network_failure` ≥ 3 ผลต่อเนื่อง ≥ 30 วินาที ส่วน Unknown และ `local_error` ล้าง streak ไม่ได้นับเป็นเน็ตล่ม จะได้ไม่สลับเพราะบั๊กฝั่งเราเอง
- **Failback ช้ากว่า**: preferred ต้อง success ≥ 5 ครั้งต่อเนื่อง ≥ 120 วินาที และพ้น cooldown 60 วินาที แต่ถ้าสำรองเสียจริงจะกลับได้ทันที (hysteresis: ขาไปไวกว่าขากลับ กัน ping-pong)
- **Storm guard**: สลับเกิน 3 ครั้งใน 10 นาที Pause (`SWITCH_STORM`)

ใน `AutoFailoverService.tick()` หลัง `activate` ไม่เชื่อค่าตอบกลับของ Helper ทันที: อ่าน route status ซ้ำจนผู้ชนะเป็นเป้าหมาย รอ HTTPS success ใหม่ที่เกิดหลังสลับ (ไม่เกิน 45 วินาที) อ่านผู้ชนะอีกรอบ แล้วจึงส่ง `confirm` ถ้าไม่ผ่านจะสั่ง `rollback` หนึ่งครั้งแล้ว Pause ไม่ retry วน

## เช็คด้วยตัวเอง

1. รัน `metric-helper status` (ไม่ต้อง Admin) ดู `interfaces[].effective` กับ `winnerGuid` เทียบกับ `Get-NetIPInterface` และ `Get-NetRoute` ใน PowerShell
2. รัน `npm run test:helper` (คือ `cargo test` ของ `rust/metric-helper`) ดูเทส `repeated_switches_never_accumulate_metrics` กับเทส journal/partial apply ใน `auto_session.rs`
3. การสลับ metric จริงหรือ kill Helper ต้องขออนุญาตเป็นรายรอบ และถามความพร้อมก่อน UAC ทุกครั้งตาม `AGENTS.md` จากนั้นอ่าน metric, automatic และ route metric ซ้ำเพื่อยืนยันว่าคืนครบ
