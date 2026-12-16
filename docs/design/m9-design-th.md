# M9 — Auto Failover: แบบเสนอรอบแรก

สถานะ: **ผ่าน Admin session, Firewall-driven Auto Failover/Failback และ watchdog จริงแล้ว ยังเหลือ recovery/security/lifecycle acceptance บางส่วน** (2026-12-12)
ผู้ใช้อนุมัติ permission model ทั้งสามข้อและสั่งเริ่ม implementation แล้ว; การอนุญาตนี้ไม่แทนการอนุญาตทดสอบ Metric/Firewall เป็นรายรอบ

## Implementation และหลักฐานรอบนี้

- `src/main/auto-failover.ts`: pure controller; `auto-service.ts`: owner ของ session/verify/stop; `probe-scheduler.ts`: polling + cache ร่วมให้ UI; `auto-helper.ts`: stdio bridge ไป Helper ที่ติดตั้งแบบ protected
- `rust/metric-helper/src/auto_{native,plan,session}.rs`: named pipe **สองช่องทางเดียวแยกรับ/ส่ง**, OS peer PID + retained process handle, logon SID ACL, reject remote/first instance, machine-wide writer lock, heartbeat/watchdog, baseline planner และ journal ก่อน Set
- Journal ใช้ `%ProgramData%\TwinEther\state.json` **ไฟล์เดียวกับ M8 แต่ version 2**: M8 รุ่นเดิมจะปฏิเสธ set เพราะเห็นไฟล์ค้าง และ restore เดิมจะปฏิเสธ version ใหม่; Helper ปัจจุบันแยก `pending` (v1) กับ `autoPending` (v2) ไม่ตี Auto ที่เปิดอยู่เป็น state เสีย
- `auto-failover-panel.tsx` + preload/shared API: เลือกคู่เส้น, ยืนยันสิทธิ์, เปิด/หยุด/กู้, lock Manual, สถานะภาษาไทยและประวัติ Auto สูงสุด 100 รายการ
- NSIS เปลี่ยนเป็น per-machine/assisted installer; Helper ตรวจ owner/DACL/reparse point ของ exe และ ancestors ภายใต้ Program Files ก่อนเปิด Auto; dev/unpacked ที่ผู้ใช้เขียนทับได้เปิด Auto จริงไม่ได้ แอปหลักยังไม่ elevated
- ผ่าน: Node tests **98**, Helper **31**, Probe **17**, Agent **10**; typecheck และ scoped ESLint (`src` + สคริปต์/เทส M9) ผ่าน; UI mock M9/M8/M6 และ axe Light/Dark ผ่าน; `npm run build:win` ผ่าน ได้ `dist/twinether-0.1.0-setup.exe` และติดตั้งรุ่นแก้ไข Probe/startup cleanup ใน Program Files แล้ว
- Read-only live Agent: Ethernet/Wi-Fi ทั้งคู่ได้ `status=ok`, `classification=success`, source ตรง Interface; ไม่เปลี่ยน Metric/Firewall
- Packaged read-only live (`verify-m6-live.mjs dist/win-unpacked/TwinEther.exe`): Internet/Portal ทั้งสองเส้น, packet-loss warmup, navigation/theme/session/event continuity และ Start/Stop ผ่าน ไม่มี page error; Auto ยังปิดอยู่ตลอดรอบนี้
- `scripts/verify-m9-session.mjs` **ผ่านหนึ่งรอบ Admin จริงแล้ว** ตามอนุญาตของผู้ใช้ (backup → preferred → stop) พร้อม fresh bound Internet probe และ final baseline verification; การรันซ้ำต้องมี `--apply-approved-round` และผู้ใช้อนุญาตเป็นรายรอบ
- ยังไม่พิสูจน์: adversarial IPC ข้าม process จริง, Sleep/Stop/Quit ระหว่าง Switching, recovery หลังไฟดับ, ถอดสาย/ISP ดับจริง และ code signing; ไม่ถือว่าผล Firewall เฉพาะโปรแกรมพิสูจน์ outage ทุกแบบ
- ข้อจำกัด typed TLS: transport ที่มี marker/timeout และ HTTP/DNS response ที่ผิดสัญญานับเป็น network failure; native-tls บน Windows ไม่เปิด raw certificate error ให้แยกจาก local error ได้ครบ จึงคง TLS failure ที่ไม่ทราบสาเหตุเป็น **local_error/ไม่สลับ** ห้ามแก้ด้วยการเดาจาก error string

ข้อค้นพบระหว่างตรวจ: fixture Portal เดิมอ่าน HTTP request แค่ครั้งเดียวทำให้ปิด socket ทั้งที่ข้อมูลยังค้าง → TCP reset; แก้ให้อ่าน headers จบโดยจำกัดขนาด/เวลาแล้ว Probe ผ่าน ส่วน transport ทดลองแบบ duplex handle clone เกิด blocking ข้าม read/write จึงเปลี่ยนเป็นสอง pipe และเพิ่มเทสส่งผลขณะฝั่งรับกำลังรอ (ผ่านโดยไม่ต้อง Admin)

### หลักฐาน Admin session รอบแรก (2026-12-12 11:32 ICT)

ผู้ใช้อนุญาตติดตั้ง Program Files + ทดสอบ Metric หนึ่งรอบ โดยไม่แก้ Firewall; ทำตามขอบเขตนี้ครบ ไม่มีการทดสอบ outage เพิ่ม

- ติดตั้ง `dist/twinether-0.1.0-setup.exe` แบบ per-machine ไป `C:\Program Files\TwinEther` สำเร็จ (exit 0); Helper SHA-256 ตรง manifest, exe/resources/app directory owner เป็น Administrators, Program Files owner เป็น TrustedInstaller, ไม่มี reparse point และ Users มี Read & Execute
- เปิด session ผ่าน Rust bridge → UAC → Elevated Helper จริงหนึ่งครั้ง; protected-path/ACL และ authenticated pipe ข้ามระดับสิทธิ์ใช้งานได้ในกรณีปกตินี้ (ไม่ใช่การพิสูจน์ทุกกรณีโจมตี)
- ก่อนเริ่ม: Wi-Fi ifIndex 2 interface metric 10 + route 10 = effective 20 (เส้นหลัก), Ethernet ifIndex 15 interface 50 + route 50 = effective 100; automatic=false ทั้งคู่ และไม่มี state ค้าง
- Activate backup Ethernet: Wi-Fi interface 10→140, effective 150; Ethernet คง 50/effective 100; routing winner เป็น Ethernet และ fresh bound HTTPS probe ผ่าน จึง confirm
- Activate preferred Wi-Fi: Wi-Fi กลับ 10/effective 20; Ethernet คง 50/effective 100; routing winner เป็น Wi-Fi และ fresh bound HTTPS probe ผ่าน จึง confirm
- Stop-and-restore และอ่านสถานะซ้ำอิสระ: metric/automatic/route metric ของทั้งคู่ตรง baseline ครบ, winner กลับ Wi-Fi, pending=false, autoPending=false, ไม่มี state.json และ process `metric-helper` เหลือ 0
- แอป M9 ติดตั้งค้างไว้ใน Program Files; แอป M8 per-user เดิมยังอยู่ที่ `%LOCALAPPDATA%\Programs\twinether` ไม่ได้ถอนโดยอัตโนมัติ

### Firewall-driven Failover/Failback + watchdog (2026-12-12 11:43–11:47 ICT)

ผู้ใช้อนุญาตเปลี่ยน Metric/Firewall ในรอบนี้ โดยคืนครบหลังทดสอบ ใช้ `scripts/verify-m9-failover.mjs --apply-approved-round` กับแอปที่ติดตั้งจริง และ `verify-m9-firewall.ps1` เป็น fixture ยกสิทธิ์สำหรับกฎชื่อ UUID เฉพาะรอบ

- ขอบเขตกฎ: Outbound TCP remote port 443 เฉพาะ `C:\Program Files\TwinEther\resources\network-agent.exe`, InterfaceAlias Wi-Fi และ source IPv4 ของ Wi-Fi; บล็อก socket จริงของ Probe โดยไม่ปิด Adapter หรือทำให้ ISP/แอปทุกตัวดับ ดูพารามิเตอร์จาก [New-NetFirewallRule](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule)
- Fixture มี finally ลบเฉพาะกฎตัวเอง, deadline 12 นาที, ตรวจ owner/heartbeat ของตัวทดสอบ และตรวจ Metric/Firewall fingerprint ก่อน–หลัง; ไม่แก้กฎที่มีอยู่เดิม ไม่ปิด firewall profile
- Calibration ก่อนแก้พบ Wi-Fi `probe_failed/local_error` ขณะ Ethernet `ok/success`: Windows ปฏิเสธ **TCP connect** หลัง source bind สำเร็จ จึงเพิ่ม typed `connect_denied` เฉพาะ raw WinSock 10013 ที่จุด connect เป็น network_failure; bind/setup ที่ได้ error เดียวกันยังเป็น local_error และไม่นับ packet loss ตามความหมาย [WSAEACCES](https://learn.microsoft.com/en-us/windows/win32/winsock/windows-sockets-error-codes-2)
- Regression ใหม่พิสูจน์ stage distinction; หลังแก้ calibration จริงได้ Wi-Fi `probe_failed/network_failure/connect_denied` และ Ethernet `ok/success`; build/test/install ใหม่ก่อนรันรอบเต็ม
- **Auto Failover:** เริ่ม Monitoring/Auto ผ่าน IPC ของแอป Program Files จริง ใช้ main scheduler/controller, Agent, Helper และเวลาจริงทั้งหมด; บล็อกที่ 11:43:41 → ยืนยัน backup Ethernet ที่ 11:44:24 = **42,375 ms**; winner จริงเป็น Ethernet, Wi-Fi interface metric 140/effective150, Ethernet50/effective100, fresh Internet หลังสลับผ่าน ไม่มีการเรียก Manual Switch ระหว่างเคสนี้
- **Auto Failback:** ลบกฎที่ 11:44:25 → controller สั่งกลับเมื่อ recovery ผ่านเกณฑ์ 120 วินาที แล้วตรวจ Internet จบที่ 11:46:47 = **142,089 ms** หลังปลดบล็อก; winner Wi-Fi, metric10/effective20, Ethernetคง50/effective100 ไม่มีการกดสลับกลับเอง
- **Heartbeat watchdog:** เปิด session ใหม่/activate backup แล้วหยุดเฉพาะ timer heartbeat ใน Node caller โดย owner bridge ยังมีชีวิต; Helper คืน baseline เองและปิดใน **14,562 ms**; ไม่ส่ง stop/restore เพื่อช่วยให้ผ่าน
- **Owner-loss watchdog:** อีก session บน backup แล้ว terminate process ของ Rust bridge ที่เป็น owner; Helper คืน baseline เองใน **571 ms**; ไม่ได้ kill Elevated Helper และไม่ส่ง restore
- ปิดรอบแล้ว fingerprint กฎ PersistentStore **597 รายการ** ตรงก่อน/หลัง (`93B0A500C129CCE85DF2C84C7CF4DAE0DAF9A42EBD4C7446AF2750DB74091528`) และ firewall profile settings ตรงเดิม; กฎทดสอบเหลือ **0**
- ตรวจอิสระหลังจบ 11:47:40: Wi-Fi metric10/manual, Ethernet50/manual, route metrics10/50, winner Wi-Fi, pending=false, autoPending=false, state.json ไม่มี และ Helper process เหลือ0
- เวลาเหล่านี้เป็นผลการทดสอบเครื่องนี้ ไม่ใช่ SLA; รายงาน local ที่ไม่ commit อยู่ `docs/m9-failover-result.local.json`

### UAC negative/lifecycle และ Sleep/Resume (2026-12-12)

ผู้ใช้อนุญาต UAC ยกเลิก/ตอบช้า และ Sleep/Resume โดยเปลี่ยน Metric ได้และต้องคืนครบ; รอบนี้ไม่แก้ Firewall ก่อนเปิด UAC ทุกหน้าต่างต้องถามความพร้อมและรอคำตอบ ตามกติกาที่ผู้ใช้เพิ่มใน CLAUDE.md

- พบจริงก่อนแก้: ผู้ใช้กด No → IPC ได้ UAC_CANCELLED แต่ controller ค้าง Paused/HELPER_CLOSED แทน Off โดย Metric ไม่เปลี่ยน; `onLost` เปลี่ยน generation ระหว่าง startup ทำให้ catch ของ start ข้าม cleanup
- แก้ `AutoFailoverService` ให้ startup failure อยู่ในทางจัดการของ start เอง; `AutoHelper` ไม่รับ close/error/connected จาก child เก่าที่ถูกแทนที่แล้ว เพิ่ม regression 3 ข้อ (cancel+loss, timeout+loss, stale-child callback) และ build/install ใหม่
- หลังแก้ ผู้ใช้กด No จริงเวลา 12:12:10: UAC_CANCELLED ใน **1,540 ms**, controller Off, Metric/automatic/route metric ตรง baseline, ไม่มี stateค้าง (`docs/m9-lifecycle-cancel.local.json`)
- production timeout จริงเวลา 12:09:51: **120,080 ms**, UAC_TIMEOUT → Off, Metric ไม่เปลี่ยน และ Windows ปิด prompt เมื่อ owner ถูก terminate; เก็บผลไว้ `docs/m9-lifecycle-timeout.local.json` แม้เดิมเปิด fixture ใน mode cancel จึงไม่ถือเป็นผลกด No
- Late approval จริงใน Rust bridge เวลา 12:22:34: ได้ผลหลัง **136,818 ms** เป็น UAC_TIMEOUT/exit14 ก่อน handshake/commit; ตรวจต่อ15s ไม่มี Metric/state เปลี่ยนและ Auto Off (`docs/m9-lifecycle-late-native.local.json`)
- รอบที่อนุมัติก่อน deadline ไม่นับเป็นผล late approval; fixture บันทึกเวลาที่รับ response ทันที ไม่ใช้เวลา process exit ซึ่งอาจรวม watchdog15s และไม่ส่ง commit ในเคสนี้
- Sleep fixture รอบแรกติด PID: `app.process().pid` ของ Playwright Windows เป็น cmd wrapper; แก้เป็น `app.evaluate(() => process.pid)` และตรวจ path ของ Electron main ก่อนใช้ รวม guard ไม่ kill process ที่ไม่ผ่าน validation
- Sleep รอบ 12:29 และ 12:41 พบปัญหา timing และ Playwright page handle หลุดหลังตื่น จึงปรับ fixture ให้บันทึก power events และเรียก backend ผ่าน window เดิมของ Electron main; สาเหตุ page handle หลุดยังไม่ยืนยัน
- Sleep รอบ 12:47 ผ่านการตรวจ Auto paused 10 วินาทีโดยไม่สลับ แต่ cleanup ผ่าน Playwright ค้าง จึงแก้ fixture ให้ Electron main quit พร้อม forced exit หลัง 5 วินาที
- **Sleep รอบล่าสุด 12:52–12:53 ผ่าน:** หลับจริง 32.6 วินาที, ได้ suspend/resume ครบ, Auto paused 10 วินาทีไม่สลับ และ fixture ปิดแอปเอง exit 0; ตรวจแยกแล้ว Wi-Fi metric 10, Ethernet 50, pending=false และไม่มี TwinEther/Helper ค้าง (`docs/m9-lifecycle-sleep.local.json`)
- ผลนี้ยังไม่ครอบคลุม Sleep/Stop/Quit ระหว่าง Switching และไม่ยืนยันสาเหตุ page handle หลุดรอบก่อน

## สิ่งที่ผู้ใช้จะได้

เลือกเส้นหลักที่ต้องการ (preferred) กับเส้นสำรองอย่างละหนึ่ง เปิด Auto Failover แล้วแอปสลับไปเส้นสำรองเมื่อเส้นหลักเสียต่อเนื่อง และกลับเมื่อเส้นหลักฟื้นนิ่งพอ ทำงานเฉพาะตอนเปิดแอปและ Monitoring อยู่

- รอบแรกรองรับ **Physical IPv4 สอง Interface ที่ระบุ GUID**; ไม่ทำลำดับสำรองหลายเส้น, IPv6, VPN routing, latency/loss optimization, bonding หรือ M11
- Metric มีผลต่อ **Connection ใหม่**; Connection เดิมไม่ย้ายข้าม ISP ถ้าเส้นเดิมตายต้องรอแอปเจ้าของ Connection เชื่อมต่อใหม่ ไม่รับประกันว่าเกม/ดาวน์โหลดจะต่อเนื่อง
- Windows อาจเลือกเส้นที่เหลือเองเมื่อสายหลุด; แอปต้องอ่านผู้ชนะจริงก่อนทำ ห้ามอ้างว่าตัวเองสลับสำเร็จเพียงเพราะเห็น link down
- ใช้ endpoint ของ M5 เดิม การตรวจไม่ผ่านหมายถึงเส้นนั้นเข้าถึง endpoint ไม่สำเร็จ ไม่ได้พิสูจน์ว่า Internet ทุกปลายทางเสีย

## สิ่งที่โค้ด M8 ใช้ตรง ๆ ไม่ได้

| หลักฐานในโค้ด                                                                  | ผลต่อ M9                                                                                           |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `metric-helper` ทำครั้งเดียวแล้วจบ; ทุกการแก้ผ่าน UAC                          | เรียกแบบเดิมตอน outage จะต้องรอคนกด จึงไม่ใช่ Auto Failover                                        |
| `plan.rs` ยก Metric ของเส้นอื่นขึ้นอย่างเดียว; ปฏิเสธ state ค้าง               | เรียก set-primary สลับซ้ำไม่ได้ และจะสะสมค่า Metric หากปลด guard ทิ้งเฉย ๆ                         |
| Internet/Portal polling อยู่ renderer, รอบใหม่หลังผลเดิม 10 วินาที             | ตัวตัดสินต้องย้ายไป main; navigation/render throttling ไม่ควรเป็นคนคุมเส้นทาง                      |
| `interface_probe.rs` รวม `io::Error` หลายชนิดเป็น probe_failed                 | ยังแยก network failure จาก bind/local resource/TLS setup error ไม่ครบ ต้องแก้สัญญาผลก่อนใช้สั่งงาน |
| Adapter reset อาจเปลี่ยน Metric; routeEpoch เปลี่ยนทำให้ผล probe เก่าใช้ไม่ได้ | ห้ามถือ plan/ผล Health เก่าว่ายังจริง ต้องอ่าน Windows ใหม่และ reset หลักฐานตาม generation         |

## ข้อเสนอสิทธิ์: Helper อยู่เฉพาะ Auto session

พี่แนะนำ **Elevated Helper แบบมีอายุเท่า session**: UAC หนึ่งครั้งเมื่อผู้ใช้เปิดโหมด Helper อยู่จนปิดโหมด/ปิดแอป/ช่องควบคุมขาด ไม่ติดตั้ง Windows Service หรือ Scheduled Task และไม่รัน Electron เป็น Admin

- M8 manual commands เดิมยังใช้แบบเดิม; เมื่อ Auto ถือ session อยู่ ให้ปฏิเสธ manual set/restore ด้วย `AUTO_SESSION_ACTIVE` และใช้ปุ่มหยุด Auto เพื่อคืนค่าก่อน
- ใช้ machine-wide lock ร่วมกันทุก instance/ทุก command; one writer จริงที่ Helper ไม่ใช่แค่ Promise queue ของ main
- เปิดโหมดต้องไม่มี M8/M9 recovery state ค้าง, มีสอง GUID ที่ไม่ซ้ำ, Physical/Connected/IPv4/default route, Health พร้อม และไม่มี default-route competitor นอกคู่ที่อาจชนะ; ถ้าไม่ครบแสดงเหตุผลและไม่เริ่ม
- ขอ UAC ตอนเปิดโหมดด้วยหน้าสรุปสิทธิ์ หากกด No/เปิดไม่สำเร็จให้กลับ Off ไม่ retry UAC เอง
- หลัง UAC ต้อง handshake + commit จาก main ที่ยังเปิด session เดิมอยู่ก่อนมีสิทธิ์แก้ Metric; อนุมัติ prompt ช้าหลังยกเลิก/timeout ต้องหมดอายุโดยไม่แก้อะไร
- Heartbeat ทุก 3 วินาที; ขาด 15 วินาทีหรือ owner process ตาย ให้หยุดรับคำสั่งใหม่ คืน baseline แบบตรวจ ownership แล้วออก ถ้าคืนไม่ครบเก็บ recovery state; ไม่รับคำสั่งจาก client ใหม่เพื่อสาน session เดิม

### ช่องควบคุมและขอบเขตความเชื่อถือ

ใช้ named pipe สองช่องแบบ local-only: explicit DACL สำหรับ logon session ที่เริ่มงาน + Administrators/SYSTEM, reject remote clients, จำกัดหนึ่ง owner และยืนยันตัวตน process ทั้งสองฝั่งด้วยข้อมูลจาก OS (PID + retained process handle + logon SID และ executable path) ไม่เชื่อ PID ที่ส่งใน JSON อย่างเดียว ชื่อสุ่มช่วยลดการชนแต่ไม่ใช่หลักฐานสิทธิ์

Microsoft ระบุให้กำหนดสิทธิ์ pipe อย่างชัดเจน และใช้ logon SID จำกัด session; ระวังสิทธิ์ generic write ที่ให้สร้าง pipe instance ได้ด้วย ดู [Named Pipe Security](https://learn.microsoft.com/en-us/windows/win32/ipc/named-pipe-security-and-access-rights) และ [CreateNamedPipeW](https://learn.microsoft.com/en-us/windows/win32/api/namedpipeapi/nf-namedpipeapi-createnamedpipew) สำหรับการปฏิเสธ remote client

- คำสั่งจำกัดเป็น `status`, `heartbeat`, `activate(preferred|backup)`, `stop-and-restore`; session กำหนดสอง GUID ไว้ตั้งแต่เปิด ไม่รับ GUID/Metric/path/shell ใหม่ระหว่าง session
- ทุกคำสั่งมี session ID + sequence + request ID; serialize, จำกัดขนาดข้อความ/คิว/เวลา, reject replay และคำสั่งหลัง stop; คำขอซ้ำต้องไม่แก้ซ้ำ
- Helper ตรวจ eligibility/route/Metric/state เอง; main เป็นคนประเมิน Health แต่สั่งได้เฉพาะเปลี่ยนบทบาทของคู่ที่ผู้ใช้อนุญาต ไม่เปิด API รันโปรแกรมทั่วไป
- การระบุ owner process ป้องกัน client อื่นมาเสียบแทน ไม่ได้ป้องกัน main process ที่ถูก compromise จากการสั่งงานในขอบเขตที่ได้รับสิทธิ์แล้ว
- **ข้อที่ผู้ใช้อนุมัติแล้ว:** ย้ายจาก per-user ไปติดตั้งใน Program Files ที่ผู้ใช้ปกติเขียนไม่ได้; hash ใช้ตรวจความตรงกับ build และไม่ใช่ลายเซ็น ส่วน signing ยังจำเป็นก่อนแจกจ่าย ไม่ใช้การยอมรับความเสี่ยง M8 มาแทน M9
- ถ้าไม่ยอมมี Helper ค้าง ทางเลือกคือแจ้งเตือนแล้วให้คนกดสลับผ่าน M8 ซึ่งต้องเรียกว่า assisted switch และไม่ผ่านเป้าหมาย Auto ของ M9

## Metric: สลับสองแผนที่ไม่สะสมค่า

ไม่แก้กฎ M8 ให้ยอมทับ pending state แต่เพิ่ม Auto session/ledger แยก version และมี discriminator ชัดเจน

1. บันทึก baseline ของคู่ GUID (`metric`, `automatic`) จาก Windows ก่อนแก้ครั้งแรก และเก็บไว้ตลอด session ใน ProgramData ที่ ACL ป้องกันแบบ M8
2. สร้าง plan จาก **baseline และ route metric ปัจจุบัน** ทุกครั้ง ไม่คำนวณจากค่าที่ยกขึ้นรอบก่อน: ค่า interface ของผู้ชนะ = baseline; อีกเส้น = `max(baseline, effective(ผู้ชนะ) + 50 − routeMetric(อีกเส้น))`; ช่วงค่าที่ตั้ง 1..9999 ถ้าทำไม่ได้ปฏิเสธทั้งแผน
3. ระหว่าง Auto ใช้ `automatic=false` กับคู่ที่ควบคุม เพื่อคุม effective ให้แน่นอน; ตอนหยุดคืน metric และ automatic ตาม baseline ซึ่งอาจเป็นค่า runtime ก่อนเริ่ม ไม่ใช่ค่าถาวรใน Registry
4. เช่น baseline Wi-Fi 10+route10, Ethernet 50+route50: preferred Wi-Fi = interface 10/50; backup Ethernet = interface 140/50; กลับ preferred = 10/50 ค่าไม่ไต่เป็น 200, 250 ต่อไป
5. ก่อน Set แต่ละชุด เขียน transaction แบบ atomic: baseline, last verified applied, before-image, intended plan, operation ID, phase; ถ้า persist ไม่สำเร็จห้าม Set หลัง Set อ่าน actual values + ผู้ชนะจริงแล้วจึง commit
6. ใช้ GUID เป็น identity อ่าน ifIndex ใหม่ทุกครั้ง; เฉพาะสองเส้นที่ยินยอม ไม่แตะ Interface ที่สาม/Virtual/VPN หากมีคู่แข่งใหม่/route topology เปลี่ยนจน plan เดิมใช้ไม่ได้ให้ Pause และแสดงเหตุผล
7. หาก Adapter หาย/reset หรือ metric/automatic ต่างจาก last applied โดยไม่มี transaction ที่อธิบายได้ ให้ Pause (`EXTERNAL_CHANGE`) ไม่ไล่เขียนแข่ง Windows/ผู้ใช้ ไม่สร้าง baseline ใหม่ทับต้นฉบับ

การเขียนหลาย Interface ไม่ atomic ระดับ Windows: ต้องมี before-image กู้ partial apply และอ่าน route จริงระหว่างทดสอบ ห้ามประกาศว่าจะไม่มีช่วงสะดุด

## Health ที่ใช้ตัดสิน

main เป็นเจ้าของ polling/scheduler และ controller; renderer สมัครรับ snapshot อย่างเดียว ทั้ง UI และ Auto ใช้ผลชุดเดียว ไม่ยิงซ้ำ controller ใช้ monotonic clock นับระยะเวลา; wall clock ใช้แสดงผลเท่านั้น

- ใช้ worker/queue จำกัดเดิมของ Agent; completion-based polling Internet/Portal ทุก 10 วินาทีและ local/discovery ทุก 5 วินาทีสำหรับคู่นี้ ไม่สะสมงานเมื่อปลายทางช้า; ไม่รับประกันสลับภายใน 30 วินาที เพราะ probe มีเวลารอของตัวเอง
- แต่ละผลต้องผูก monitoring session + routeEpoch + GUID + source generation + probe ID; ซ้ำ/ย้อนลำดับไม่นับเพิ่ม รับเฉพาะผลที่เริ่มหลัง arm หรือหลังเปลี่ยน generation
- ใช้เวลาจบงานที่ main รับและ request start monotonic เป็นเกณฑ์ freshness พร้อม deadline ไม่เชื่อ checkedAt ที่เลื่อนตามนาฬิกาเครื่อง; TTL เริ่มที่ 45 วินาที และไม่รับผลเกิน deadline
- เพิ่ม typed classification จาก probe core: `success`, `network_failure`, `local_error`, `unknown`, `unsupported`; status/reason เดิมเก็บเพื่อแสดง UI ได้ แต่ห้ามเดาว่าทุก `probe_failed` เป็น network failure
- `network_failure` ได้แก่ network timeout/refused, `connect_denied` (WinSock10013 เฉพาะขั้น TCP connect หลัง bind สำเร็จ) และคำตอบ DNS/HTTPS ไม่ตรงสัญญา endpoint; local bind/config/resource/TLS initialization/IPC error เป็น Unknown พร้อมเหตุผล ต้องแยกที่จุดเกิดจริง ไม่ตัดสินจาก error string; certificate failure ที่ native-tls ไม่เปิดชนิดสาเหตุให้แยกจะยังเป็น local_error ตามข้อจำกัด implementation ด้านบน
- Gateway ICMP/packet loss เป็นข้อมูลประกอบ ไม่ใช้ตัดสิน Internet ล่มลำพัง; Portal `login_required` เป็นหลักฐานเส้นใช้งานไม่ได้ ส่วน Portal Unknown ไม่ใช่ failed packet และไม่ล้ม HTTPS ที่สำเร็จเอง
- `healthy`: HTTPS success ล่าสุด และไม่มี Portal login_required ที่ยัง fresh; สำรองต้องมี success อย่างน้อย 2 ครั้งต่อเนื่องห่างรวม ≥10 วินาที, ช่องว่าง ≤45 วินาที, ล่าสุดยัง fresh และมี IPv4 default route จริง
- `failed`: network_failure หรือ fresh login_required ต่อเนื่อง ≥3 ผลที่ไม่ซ้ำและกินเวลา ≥30 วินาที; success ล้าง failure streak; Unknown/ผล stale ล้าง streak ของสัญญาณนั้น ไม่ทำให้เป็น failed
- สายหลุดจริง: ยืนยัน disconnected/disabled จาก Windows 2 ครั้งห่าง ≥5 วินาที; interface_missing/read error เป็น Unknown ไม่ใช่หลักฐานถอดสาย ต้อง recheck eligibility/ผู้ชนะก่อนสั่ง
- ทั้งคู่เสีย/Unknown หรือสำรองยังไม่ healthy: ไม่สลับสุ่ม คง route ที่ Windows ใช้และแจ้งว่าไม่มีเส้นสำรองที่ยืนยันได้; endpoint เดียวเสียทั้งสองเส้นต้องไม่เกิด ping-pong

## Hysteresis และ state machine

ค่าตัวเลขทั้งหมดเป็น **ค่าเริ่มต้นสำหรับทดสอบ ยังไม่ใช่ SLA**

| สถานะ                         | เหตุการณ์/เงื่อนไข                                                                      | การกระทำ                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Off → Arming                  | ผู้ใช้ยืนยันคู่เส้นและ UAC                                                              | handshake, เก็บ baseline, รอหลักฐาน Health ใหม่; หากหมดเวลา 120s ให้ยกเลิกและคืนค่าถ้ามีการแก้ |
| Arming → WatchingPreferred    | preferred healthy + backup ready                                                        | ตั้ง preferred ถ้าจำเป็นแล้ว verify; โหมดเปิดสมบูรณ์เมื่อทราบผลจริง                            |
| WatchingPreferred → Switching | preferred failed/offline ยืนยันแล้ว + backup healthy                                    | อ่าน Windows ซ้ำ; หาก backup ชนะอยู่แล้วตรวจรับผล Windows โดยไม่ Set ซ้ำ                       |
| Switching → WatchingBackup    | apply/observe สำเร็จ + verification ผ่าน                                                | ประกาศเส้นจริง, ล้าง Health รุ่นเก่า, เริ่ม cooldown 60s                                       |
| WatchingBackup → Switching    | preferred ฟื้น ≥120s และ ≥5 successes ต่อเนื่อง, backup ยังใช้งานได้, พ้น cooldown      | failback กลับ preferred โดยใช้ plan ไม่สะสมค่า                                                 |
| WatchingBackup → Switching    | backup เสียยืนยันแล้ว แต่ preferred healthy ตามเกณฑ์สำรอง                               | emergency return ไม่ต้องรอ recovery 120s/cooldown; ห้ามข้าม readiness และ safety guards        |
| สถานะทำงาน → Paused           | external change, Helper/Agent error, invalid state, verification fail หรือ switch storm | หยุดคำสั่งอัตโนมัติ แจ้งเหตุผล เก็บหลักฐานและ recovery state                                   |
| ทุกสถานะ → Stopping → Off     | ปิดโหมด/หยุด Monitoring/ปิดแอป                                                          | ยกเลิกคิว รอคำสั่งที่กำลังทำถึงจุดกู้ที่แน่นอน คืน baseline แบบตรวจ ownership แล้วออก          |

- จำกัด route transitions ที่ยืนยันจริงไม่เกิน 3 ครั้งใน rolling 10 นาที; ครั้งที่ 4 ให้ Pause รวม transition ที่ Windows เปลี่ยนเองด้วยเพื่อไม่ซ่อน route flapping; resume ต้องผู้ใช้กดและสะสม Health ใหม่
- ถ้าช่วง Arming preferred ไม่พร้อม ให้ไม่เปิดโหมดในรอบแรก พร้อมบอกเหตุผล ไม่แอบเปลี่ยนความหมาย preferred เป็นใครก็ได้
- Sleep/resume, Agent restart, เปลี่ยน selection หรือ Stop Monitoring: ยกเลิก streak/คำสั่งค้าง; sleep ให้ Pause และตรวจใหม่หลังตื่น ไม่ใช้เวลาหลับสะสม recovery; selection ต้องหยุด Auto ก่อนแก้
- การคืน baseline เป็น cleanup ไม่ใช่ failover retry และไม่ถูก storm limiter ขวาง; หาก cleanup ค้างห้ามรายงาน Off แบบสำเร็จ ให้ `Recovery required`

## Verify และ Rollback

- Verify route ภายใน 10 วินาที: ค่าจริงตรง plan และผู้ชนะจาก routing API เป็น target; ถ้ามีผู้อื่นชนะถือว่าล้มเหลว ไม่ยก Metric ของผู้อื่นตามไปเรื่อย ๆ
- จากนั้นรับ HTTPS success ใหม่ของ target ภายใน 45 วินาที (generation หลังเปลี่ยน); จะยังขึ้น Switching/Checking จนผ่านครบ ไม่ใช้ success ก่อนเปลี่ยนมารับรองการสลับ
- ถ้า route verify ล้มเหลวหรือ Internet ไม่ผ่าน deadline: Pause และลองกู้ before-image ของ transaction หนึ่งครั้ง ไม่มี recursive retry; บอกตรง ๆ ว่าเส้นก่อนหน้าอาจยังเสีย การคืน configuration ไม่รับประกันว่า Internet จะกลับ
- stop/watchdog คืน **baseline ก่อนเปิด Auto**; คืนเฉพาะค่าที่ตรง last applied หรือ before/intended ของ transaction ค้างที่พิสูจน์ได้ หากผู้ใช้เปลี่ยนเอง/Interface หายให้เก็บเป็น conflict ไม่ทับและไม่ลบ state; UI ต้องบอกว่าอาจกลับไปเส้นที่ยังเสียเมื่อหยุด Auto
- Helper ถูก kill/power loss: ไม่รับประกันคืนทันที เก็บ durable ledger แล้ว recovery ตอนเปิดครั้งถัดไปโดยให้ผู้ใช้ยืนยัน/UAC; **ไม่ resume Auto เอง** และห้ามเดาค่าจาก ledger เสีย
- M8 recovery ต้องอ่าน state v1 เดิมได้; M8 ห้ามทับ Auto state, Auto ห้ามทับ M8 state และโปรแกรมเก่าต้องปฏิเสธ format ใหม่อย่างปลอดภัย

## UX และ API ที่เสนอ

- หน้า Network: เลือก preferred/backup, สวิตช์ Auto (ค่าเริ่มต้น Off), กล่องยืนยัน UAC/ผลต่อ Connection/คืนค่าเมื่อหยุด; ไม่มี UAC ตอนเน็ตล่มหลังเปิด session สำเร็จ
- แยกป้าย “เส้นที่ต้องการ” กับ “เส้นหลักตอนนี้” ซึ่งอ่านจาก Windows; แสดงรอ Health, Switching, cooldown/recovery, Paused และ Recovery required เป็นภาษาไทยพร้อมเหตุผลที่ทำต่อได้
- Manual controls ปิดระหว่าง Auto พร้อมปุ่ม “หยุด Auto และคืนค่าเดิม”; ถ้า state เสียไม่เสนอปุ่มแก้โดยเดา
- เพิ่ม main controller/scheduler และ Helper session transport; shared/preload API เสนอ `startAutoFailover({preferredId, backupId})`, `stopAutoFailover()`, `getAutoFailoverStatus()`, `onAutoFailoverChanged()`; UI ไม่ส่ง Health/Metric มาเป็นคำสั่ง
- Event Log เก็บเหตุเริ่ม/หยุด/สลับ/กู้/พัก พร้อม operation ID และเหตุผล ไม่ log ทุก poll; route ที่ verify แล้วแยกจากแค่ความตั้งใจสลับ หากหน้าต่างเปิดไม่ได้ให้มีสถานะค้างสำหรับเปิดดูครั้งต่อไป ไม่อ้างว่า notification ส่งแล้ว

## แผนทำและเกณฑ์ตรวจรับ

1. **Read-only foundation:** typed probe outcome + main-owned scheduler + pure controller (shadow mode ไม่เรียก Helper); พิสูจน์ decision timeline โดยไม่แตะ Metric
2. **Permission/transport spike:** handshake/owner/ACL/late UAC/heartbeat/cleanup + แผนติดตั้ง Helper ที่ป้องกันการเขียนทับ; เริ่มด้วย dry-run, ผลที่ยังไม่พิสูจน์ห้ามเขียนว่า secure แล้ว
3. **Session planner/ledger:** สอง plan, lock, transaction/recovery/version migration; ทดสอบ crash ทุก boundary โดย fixture/fake OS ก่อน
4. **ต่อ UI/IPC:** เปิด-หยุด, กู้, แสดงเหตุผล, ป้องกัน manual race; ทดสอบ navigation/theme/renderer reload ไม่เปลี่ยนเจ้าของ session
5. **Admin integration/packaged:** ต้องขอผู้ใช้อนุญาตเป็นรายรอบ พร้อม final restore และอ่าน metric/automatic/route หลังจบ ห้ามใช้คำสั่งเริ่มออกแบบนี้แทนอนุญาตทดสอบ

เกณฑ์ก่อนส่งมอบ:

- [ ] fake-clock controller: transient failure ไม่สลับ, healthy standby เท่านั้น, Unknown/local error/ซ้ำ/stale/ผิด session-source-epoch ไม่เพิ่ม streak, cooldown/emergency/failback/storm ทำงานตามเวลา
- [ ] ทั้งคู่เสีย/endpoint เสีย/Portal ต้อง login, สายหลุด/กลับ, IP/route เปลี่ยน และ preferred ฟื้นกระตุก ไม่เกิดวงจรสลับไม่หยุด
- [x] สลับ plan อย่างน้อย 100 รอบด้วย fake OS ค่าไม่โต; near-cap/automatic/partial write/conflict/คู่แข่งที่สามปฏิเสธอย่างมีเหตุผล
- [x] UAC Yes/No/late approval และ timeout
- [x] Kill Elevated Helper หลังยืนยันการสลับ แล้วเปิดแอปใหม่และกู้ค่าผ่าน UAC
- [ ] Client ปลอม/replay/remote/pipe squatting, kill Electron main, duplicate app/manual command, state corrupt และ recovery หลังไฟดับ
- [ ] Sleep/resume/Stop/Quit ระหว่าง Switching ไม่ทิ้งคำสั่งช้าไปแก้หลังยกเลิก; recovery conflict ไม่ทับค่าของผู้ใช้
- [x] package จริง: Firewall failure แยก Interface + auto recovery/failback, route/readback/HTTPS socket ใหม่ตรงเส้นที่เลือก และ baseline metric/automatic คืนครบ
- [x] watchdog จริง: heartbeat หายขณะ owner มีชีวิต และ owner bridge ถูก terminate คืน baseline โดยไม่ส่ง restore
- [x] Sleep/resume จริงขณะ Auto ทำงาน: paused หลังตื่น ไม่สลับ และ cleanup คืน baseline
- [ ] ถอดสาย/ISP ดับจริง
- [ ] Regression M5/M6 binding/session isolation และ M8 manual ผ่าน; UI keyboard/ข้อความไทย/Light-Dark ผ่าน

## ข้อตกลงที่ผู้ใช้อนุมัติแล้ว (2026-12-12)

1. ใช้ Helper ที่ถือ Admin เฉพาะตอนเปิด Auto session
2. ติดตั้ง Helper ใน protected path; implementation รอบนี้เลือกติดตั้งแอปทั้งชุดแบบ per-machine ใน Program Files เพื่อไม่เพิ่มตัวอัปเดต Helper อีกชุด
3. หยุด/ช่องควบคุมขาด = คืน baseline แม้ preferred อาจยังเสีย; ถ้าค่าปัจจุบันไม่ใช่ค่าที่ Auto เป็นเจ้าของให้เก็บ conflict แทนการทับค่า

ขั้นต่อไปคือเก็บ negative/lifecycle acceptance ที่ยังเหลือ (Sleep/Stop/Quit ระหว่าง Switching, adversarial IPC และ physical disconnect); ถ้าจะแก้ Metric/Firewall หรือสลับจริงอีก ต้องขออนุญาตผู้ใช้เป็นรายรอบใหม่


### Kill Elevated Helper และกู้คืนผ่านแอป (2026-12-12 23:55–23:58 ICT)

- ผู้ใช้อนุญาตรอบนี้และยืนยัน baseline จากเครื่องจริง: Automatic Metric เปิดทั้งคู่, Wi-Fi 45 / Ethernet 25, route metric 10/50 และ Wi-Fi เป็นเส้นหลัก
- Fixture เปิด Auto session ผ่าน Helper ที่ติดตั้งใน Program Files แล้วสลับและยืนยัน backup Ethernet ได้จริง. หลังจับคู่ executable, PID และ session กับ bridge แล้วจึง terminate เฉพาะ Elevated Helper. Bridge รายงาน `HELPER_CLOSED`, journal ยัง valid และ Ethernet ยังเป็นเส้นหลัก
- เปิดแอปติดตั้งใหม่ พบปุ่มกู้ค่าเดิม และ Auto อยู่ Off. กดกู้ผ่าน UI และอนุมัติ UAC แล้วแอปล้างสถานะค้างและยังคง Auto Off
- Windows ยืนยันว่า Automatic Metric, ค่า metric 45/25 และ route metric 10/50 กลับครบ. Wi-Fi กลับเป็นเส้นหลัก, pending ทั้ง M8/M9 เป็น false และไม่มี TwinEther, Helper หรือ UAC ค้าง. เคสไฟดับหรือ kill ระหว่างเขียน metric ยังไม่ผ่านการทดสอบจริง

### ข้อจำกัด: baseline ที่ Helper คืนเป็นค่า runtime (ตรวจ 2026-12-16)

- Helper เขียน Metric ผ่าน `SetIpInterfaceEntry` ซึ่งแก้เฉพาะค่าที่ใช้งานอยู่ (ActiveStore) ไม่เขียน PersistentStore; "คืน baseline" จึงหมายถึงคืนค่า runtime เดิม ไม่ใช่ค่าที่คงอยู่หลัง reboot
- เครื่องทดสอบ: ผล M9 ถึง 12 ธ.ค. 12:53 คืน manual 10/50 ตรง baseline; หลัง reboot 12 ธ.ค. 21:40 Windows ใช้ automatic 45/25 (ไม่มี `InterfaceMetric` หรือ `EnableAutoMetric` ใน registry ของ Tcpip/Nsi) และค่านี้คงอยู่ทุก boot ถึงปัจจุบัน; Wi-Fi ยังเป็นเส้นหลัก (route 10 + 45 = 55 ต่ำกว่า Ethernet 50 + 25 = 75)
- PersistentStore ยังรายงาน manual 10/50 แต่ไม่ถูกนำมาใช้ตอน boot; ยังไม่ยืนยันว่าใครเขียนค่านี้และเมื่อไหร่ (log TCPIP ปิดอยู่) ต้อง reboot หรือเปลี่ยนค่าทดสอบ ซึ่งต้องขออนุญาตรายรอบและถามก่อน UAC