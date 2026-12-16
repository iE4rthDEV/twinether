# M8 Manual Switch — Design (ร่าง)

สถานะ: ส่งมอบแล้ว (PR #13 merge เข้า main 2026-12-13); เอกสารนี้คือแบบร่างและหลักฐานก่อนเขียนโค้ด; Spike อยู่ที่ `rust/metric-spike` (`npm`-style: `node scripts/rust-runner.mjs metric-spike run --list`).

## Scope (ผู้ใช้ตัดสิน 2026-12-12)

- Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยนเท่านั้น; แอปหลักไม่ใช้ Admin
- Rollback = บันทึกค่าเดิมลงไฟล์ก่อนแก้ + กู้ตอนเปิดแอปครั้งต่อไป + ปุ่มคืนค่าในแอป (ไม่ใช้ Windows Service)
- รอบแรก: สลับเส้นหลักด้วยมือ + confirm + ตรวจจาก Routing Table จริง + Rollback; ไม่รวม Auto Failover (M9) และ Per-app (M11)

## ข้อเท็จจริงจาก Spike (read-only, เครื่องนี้)

- อ่านได้ด้วย `GetIpInterfaceTable` + `GetIpForwardTable2`; เครื่องนี้ทั้งสอง Interface ตั้ง Metric แบบ manual (`automatic=false`): **Wi-Fi** (ifIndex 2, `{0664F5DE…}`) interface 10 / route 10 → effective 20 = เส้นหลักปัจจุบัน, **Ethernet** (ifIndex 15, `{CA2D5470…}`) 50 / 50 → effective 100 (แก้ label ที่เคยเขียนสลับกัน 2026-12-12 หลังเทียบกับ Get-NetAdapter; Spike/Helper ต้องแมปชื่อจาก Discovery ห้ามเดาจากลำดับ)
- Windows เลือก default route จาก `route.Metric + interface.Metric` ต่ำสุด ดังนั้น "เส้นหลัก" ที่ UI ตรวจต้องเทียบ effective ไม่ใช่ interface metric อย่างเดียว
- ค่าที่ต้องเก็บเพื่อ Rollback ต่อ Interface: `guid`, `metric`, `automatic` (ต้องคืน `UseAutomaticMetric` ด้วย ไม่ใช่แค่เลข)
- IPv4 quirk: ตั้ง `SitePrefixLength = 0` ก่อน `SetIpInterfaceEntry` — พิสูจน์แล้วว่าไม่จำเป็นบนเครื่องนี้ แต่คงไว้เป็น defensive

## Elevation Model

- แอปหลักส่งคำขอให้ Helper (exe แยก `metric-helper`) ผ่าน UAC (`runas`) ครั้งเดียวต่อการสั่ง; Helper ทำงานแล้วจบ ไม่ค้าง process
- Helper ทำได้แค่ 2 คำสั่ง: `set-primary` และ `restore` — ไม่รับคำสั่ง/Path/Command Line อิสระ
- Input ที่ Helper รับ: **GUID ของ Interface เป้าหมายเท่านั้น** (ไม่รับ path ไฟล์ state จากภายนอก — Helper ใช้ path คงที่ของตัวเอง ดูข้อ 3 ด้านล่าง); ต้องตรวจก่อนทำว่า GUID อยู่ในรายการ Interface จริงของเครื่อง และ metric ที่คำนวณอยู่ช่วง 1..9999
- Helper คำนวณค่าใหม่เอง (ไม่เชื่อตัวเลขจากแอป); แอปส่งแค่ "ใครเป็นเส้นหลัก" — กติกาคำนวณดูข้อ 1 ด้านล่าง

## Rollback

- ก่อนแก้: เขียน state (`guid`, `metric`, `automatic`, เวลา, id ของการสั่ง) ลงไฟล์แบบ atomic (เขียน temp → rename) แล้วค่อยเรียก Set; ถ้าเขียน state ไม่ได้ ห้ามแก้
- ย้อนกลับได้ 3 ทาง: ปุ่มคืนค่าในแอป, auto-rollback เมื่อตรวจหลังแก้แล้วไม่ผ่าน, กู้ตอนเปิดแอปครั้งต่อไปถ้ามี state ค้าง (แอปปิดผิดปกติ) พร้อมถามก่อนและแจ้งผลเสมอ
- Auto-rollback เกณฑ์ (ต้องปรับตามผลทดสอบ): หลังแก้ ภายใน N วินาที (เริ่มที่ 10) ถ้า Route ที่เลือกไม่ตรงที่ตั้งใจ หรือ Internet probe ของเส้นใหม่ล้มเหลวต่อเนื่อง → คืนค่าเดิมทันที
- state ไฟล์ลบเมื่อกู้สำเร็จและตรวจแล้วตรงค่าเดิม

## การตรวจผลหลังเปลี่ยน

- ห้ามเชื่อว่า Set สำเร็จ: อ่าน `GetBestRoute2`/Forward Table ซ้ำ แล้วยืนยันว่า default route ที่ชนะเป็น Interface ที่ผู้ใช้เลือก และ effective metric ตรงที่คำนวณ
- แจ้งผู้ใช้ก่อน Confirm ว่า Connection ที่เปิดอยู่ (ดาวน์โหลดยาว, เกม, Session เดิม) จะยังใช้เส้นเดิมจนปิด เฉพาะ Connection ใหม่เท่านั้นที่ใช้เส้นที่เลือก (ไม่ใช่ "จะหลุด" — พิสูจน์แล้วด้วยดาวน์โหลด 215 MB)

## UX รอบแรก

- ปุ่ม "ตั้งเป็นเส้นหลัก" บนการ์ด → Dialog ยืนยัน (แสดงค่าปัจจุบัน→ค่าใหม่, ผลกระทบ, UAC จะเด้ง) → ผลหลังเปลี่ยนจาก Routing Table จริง → ปุ่มคืนค่าเดิมค้างอยู่จนกว่าจะยืนยันหรือกู้

## ประเด็นที่ตัดสินแล้ว (2026-12-12; พี่ตัดสินตามหลักฐาน Spike ตามที่ผู้ใช้สั่ง "ตัดสินต่อเลย" — ผู้ใช้ค้านเปลี่ยนได้)

1. **กติกาคำนวณ Metric และขอบเขต Interface**
   - แก้ **เฉพาะ Interface ที่ "ไม่ใช่เส้นที่เลือก"** และ **ยกขึ้นอย่างเดียว ห้ามลด**: ตั้ง interface metric ของแต่ละเส้นอื่นให้ `effective ≥ effective(เส้นที่เลือก) + 50` (ช่องว่างขั้นต่ำ 50, เพดาน interface metric 9999); เส้นที่ผู้ใช้เลือก **ไม่ถูกแตะ** (เก็บค่าที่ผู้ใช้ตั้งไว้) — ถ้าเส้นอื่นห่างพออยู่แล้วไม่แก้อะไร
   - ขอบเขต: เฉพาะ Interface แบบ Physical ที่มี IPv4 default route และสถานะ Connected (ใช้ข้อมูลเดียวกับ Discovery); VPN/Virtual/Tunnel **ไม่แตะ** แต่หลังสลับต้องอ่านผู้ชนะจริง และเตือนผู้ใช้ถ้า Interface ที่ไม่ได้แตะกลายเป็นผู้ชนะแทน
   - เหตุผล: Spike พิสูจน์แล้วว่าการยกเส้นเดิมขึ้นได้ผล, ไม่ต้องเดา Metric ที่ต้องลดให้ต่ำกว่าใคร, และจำกัดผลกระทบกับค่าที่ผู้ใช้ตั้งไว้เอง (เครื่องนี้ช่องว่างเดิมกว้าง 80)
2. **Interface ที่เดิมเป็น automatic**: snapshot เก็บ `automatic` และ restore คืนให้ตรงเดิม (พิสูจน์แล้ว); ตอนยกขึ้นจะตั้ง `automatic=false` พร้อมค่าที่คำนวณ จึงห้ามข้ามขั้นเก็บ snapshot ก่อนเสมอ
3. **การป้องกัน Helper**: ไม่ทำช่อง nonce/IPC แยกในรอบแรก ใช้ชั้นป้องกันดังนี้แทน
   - UAC เป็นด่านยืนยันของผู้ใช้ทุกครั้ง; Helper รับแค่ GUID, ตรวจกับรายการ Interface จริง, metric ถูกบีบช่วง 1..9999, ไม่มี path/command อิสระ
   - **State เก็บใน `%ProgramData%\TwinEther\` ที่ Helper สร้างและตั้ง ACL ให้เขียนได้เฉพาะ Administrators** (ผู้ใช้ทั่วไปอ่านได้เพื่อ `--pending`) เพื่อกันโปรแกรมระดับผู้ใช้ปลอม state; Helper ยังต้อง parse แบบเข้มงวดเสมอ
   - **ความเสี่ยงที่ยอมรับในรอบแรก (ต้องบันทึกตรง ๆ)**: ตัวติดตั้งปัจจุบันเป็น per-user ลงใน `%LOCALAPPDATA%\Programs\twinether` ซึ่งโปรแกรมระดับผู้ใช้เขียนทับได้ → ถ้ามีมัลแวร์ระดับผู้ใช้สลับ exe Helper ก่อนผู้ใช้กด UAC จะได้สิทธิ์ Admin; ลดความเสี่ยงด้วย (ก) แอปตรวจ SHA-256 ของ Helper กับ manifest ตอน build ก่อนเรียก (ยังมีช่อง TOCTOU) (ข) UAC แสดง path จริง และ exe ยังไม่ได้ sign — ยอมรับเพราะใช้คนเดียวบนเครื่องตัวเอง เหมือนที่ยอมรับ "ไม่ทดสอบ VM สะอาด" ใน M7; ถ้าจะแจกจ่ายต้องย้าย Helper ไปที่ที่ต้องใช้ Admin เขียน (Program Files) และ sign ก่อน
   - เมื่อเปิดแอปพบ state ค้าง: ถามผู้ใช้ก่อนแล้วจึงขอ UAC เพื่อกู้ (ไม่เด้ง UAC เองตอนเปิดแอป)
4. **การทดสอบด้วย Admin**: คงกติกาเดิม — ขออนุญาตผู้ใช้ทุกครั้ง, มี final safety restore ทุกสคริปต์, คืนค่าเดิมและตรวจก่อนจบ

## ยังไม่ตัดสิน (ไว้ตอนทำ Helper จริง)

- (ตัดสินแล้ว 2026-12-12 ตอนเริ่ม Helper; ผู้ใช้ค้านเปลี่ยนได้) **protocol แอป↔Helper = arg บรรทัดคำสั่ง + ไฟล์ผล**: Helper รันครั้งเดียวแล้วจบ ไม่มี named pipe/IPC ค้าง; คำสั่ง `status` (ไม่ต้อง Admin, JSON ทาง stdout), `set-primary <guid>` และ `restore` (ต้อง Admin, ผลเขียนลง `%ProgramData%\TwinEther\last-result.json` เพราะ process ที่ยกสิทธิ์ผ่าน UAC ต่อ pipe กลับไม่ได้)
- เกณฑ์ auto-rollback (N วินาที, จำนวน probe ล้มเหลว) ต้องปรับจากข้อมูลทดสอบจริงของเส้นที่สลับ
- ทดสอบถอดสายจริง (ตอนนี้จำลองด้วย Disable Adapter)

## Helper (`rust/metric-helper`, สร้างแล้ว 2026-12-12)

- โครง: `plan.rs` (planner บริสุทธิ์), `state.rs` (state เข้มงวด/atomic), `win.rs` (Win32: ตรวจ Admin, โฟลเดอร์ ProgramData ที่เชื่อถือได้, อ่าน/ตั้ง Metric, `GetBestRoute2`), `main.rs` (คำสั่ง `status` / `set-primary <guid>` / `restore`); Physical/Connected มาจาก `network-agent/discovery.rs` ตัวเดียวกับแอป
- exit code: 0 ok, 2 อาร์กิวเมนต์ผิด, 3 ไม่ใช่ Admin, 4 โฟลเดอร์ไม่น่าเชื่อถือ, 5 มี state ค้าง, 6 Interface ไม่เข้าเกณฑ์, 7 Metric เกินเพดาน, 8 ตั้งค่าไม่สำเร็จ (rollback แล้ว), 9 ตรวจผลไม่ผ่าน (rollback แล้ว), 10 restore ไม่ครบ (เก็บ state), 11 มี Interface อื่นชนะ, 12 เขียน state ไม่ได้, 13 state เสีย
- ค่าที่ตั้งให้เส้นอื่น: `เป้า effective = effective(เส้นที่เลือก) + 50` และ metric ที่ตั้ง = เป้า − route metric (ใช้ default route metric ต่ำสุดของ Interface นั้น)
- crash hook (`--crash-at`) อยู่หลัง cargo feature `crash-test` ที่ตัว build:helper ไม่เปิด (build แยก `--features crash-test --target-dir rust/metric-helper/target-crash`)
- Spike `rust/metric-spike` ถูกแทนที่โดย Helper แล้ว เก็บไว้เป็นหลักฐาน/เครื่องมือ read-only

### หลักฐาน Helper (Admin จริง, ผู้ใช้อนุญาต, คืนค่าเดิมครบ `idx2 10/20, idx15 50/100`)

- Unit test 22 ข้อผ่าน (planner 9, state 5, discovery 3, อื่น ๆ 5)
- **Squatting**: โฟลเดอร์ที่ผู้ใช้ปกติสร้างไว้ก่อน → `UNTRUSTED_DIR` (owner ไม่ใช่ Administrators/SYSTEM) และไม่แก้ Metric; Junction ที่ชี้โฟลเดอร์อื่น → `UNTRUSTED_DIR` และไม่มีไฟล์ถูกเขียนผ่าน junction
- **โฟลเดอร์ที่ Helper สร้างเอง**: owner = `BUILTIN\Administrators`, ACL = Administrators/SYSTEM Full, Users Read & Execute; ผู้ใช้ปกติเขียนไฟล์ลงไปไม่ได้ (Access denied)
- `set-primary` Ethernet → `SWITCHED`: ยก Wi-Fi 10→140 (effective 20→150 เทียบ Ethernet 100 = ห่าง 50), Ethernet ไม่ถูกแตะ, `status` เห็น winner=Ethernet, pending=true
- `set-primary` ซ้ำขณะมี state → `PENDING_STATE` (rc 5) state ไม่ถูกแตะ; `restore` → `RESTORED` กลับ 10/manual และลบ state; `set-primary` เส้นที่ชนะอยู่แล้ว → `ALREADY_PRIMARY` ไม่สร้าง state
- GUID ว่าง/ไม่ใช่ GUID/`..\..\Windows` → rc 6/2/2 ก่อนทำงานอะไร
- ฆ่ากลางทาง: หลังบันทึก state ก่อน Set → `status` pending=true differs=false, restore ผ่าน; หลัง Set → pending=true differs=true winner=Ethernet, restore ผ่าน กลับค่าเดิม
- state เสีย (ขาดฟิลด์ / ไม่ใช่ JSON): `restore` → `STATE_INVALID` (rc 13) ไม่แตะ Interface, `set-primary` ถูกปฏิเสธเพราะ state ค้าง, `status` รายงาน `valid=false`
- รันไม่ใช่ Admin: `NOT_ELEVATED` (rc 3) — ตรวจจากเชลล์ปกติของผู้ใช้ก่อนรอบ Admin
- Ping 454 ครั้ง Timeout 1
- ข้อจำกัดของรอบทดสอบนี้ (บอกตรง ๆ): (ก) สคริปต์ข้อ 9 เขียนอาเรย์ผิดจึงได้เคส state เสียแบบ "ขาด target" และ "ไม่ใช่ JSON" เท่านั้น ส่วน "แถวขาด automatic/metric" ยืนยันด้วย unit test ไม่ใช่ Admin (ข) `runas /trustlevel` ใช้ไม่ได้บนเครื่องนี้ จึงยืนยัน NOT_ELEVATED จากเชลล์ปกติแทน (ค) ยังไม่ได้ทดสอบสลับหลาย Interface พร้อมกัน (เครื่องนี้มีแค่ 2) และเคส Interface ตั้ง automatic ผ่านตัว Helper (ครอบคลุมใน unit test ของ planner + restore automatic ใน Spike)

## การต่อเข้ากับแอป (2026-12-12)

- `src/main/route-control.ts` (ไม่ import Electron จึงเทสด้วย `node --test` ได้): `status()` เรียก Helper แบบไม่ยกสิทธิ์และ parse เข้มงวด (ผิดรูปแบบ = ทิ้ง ไม่เดา); `setPrimary(id)`/`restore()` ยกสิทธิ์ผ่าน PowerShell `[System.Diagnostics.Process]::Start` ด้วย `Verb = runas` แล้วรอจนจบ (เดิมใช้ `Start-Process -Verb RunAs -Wait` แต่ซ่อน error ของ UAC จึงเปลี่ยน ดูบั๊กด้านล่าง) แล้ว **อ่านสถานะจริงซ้ำเสมอ** (exit code อย่างเดียวไม่ใช่หลักฐาน; exit 0 แต่ผู้ชนะไม่ใช่การ์ดที่เลือก = `OTHER_INTERFACE_WINS`); ปฏิเสธ GUID ผิดรูปก่อนเปิด process ใด ๆ; ทำทีละงาน (serialize); ผู้ใช้กด UAC ปฏิเสธ = `UAC_CANCELLED`
- ตรวจ SHA-256 ของ Helper กับไฟล์ `metric-helper.exe.sha256` (สร้างโดย `build:helper`) ก่อนเรียกทุกครั้ง; build แบบ packaged บังคับให้มี hash; dev ยอมให้ไม่มีไฟล์ hash แต่ถ้ามีแล้วไม่ตรงจะปฏิเสธ — **ไม่ใช่ลายเซ็น**: ผู้ที่สลับ exe ได้มักสลับไฟล์ hash ได้ด้วย และมีช่อง TOCTOU (ความเสี่ยงที่ยอมรับไว้แล้ว)
- IPC: `getRouteStatus` / `setPrimaryRoute(id)` / `restoreRoute` (ผ่าน preload + `shared/backend.ts`); `status` ของ Helper เพิ่มฟิลด์ `lastResult` ให้แอปไม่ต้องรู้ path ของ ProgramData
- UI (หน้า "การ์ดเครือข่าย"): ป้าย "เส้นหลักตอนนี้" (จาก Routing Table จริง), ปุ่ม "ตั้งเป็นเส้นหลัก" เฉพาะการ์ด Physical ที่เชื่อมต่ออยู่, แผงยืนยันก่อนขอ UAC (บอกเส้นหลักปัจจุบัน, Metric ที่จะปรับ, UAC, Connection เดิมอยู่เส้นเดิม, rollback อัตโนมัติ), แถบ "การเปลี่ยนเส้นที่ค้างอยู่" + ปุ่มคืนค่าเดิม (state เสียไม่มีปุ่ม ไม่เดาค่า); อ่านสถานะตอนเปิดหน้าและทุก 15 วินาที
- ทดสอบ: `tests/route-control.test.mjs` 15 ข้อ (parse, hash, GUID, UAC cancel, exit code→ผล, serialize, ผู้ชนะไม่ตรง) และ `scripts/verify-m8-ui.mjs` (Edge + mock: ยกเลิก/ยืนยัน/คืนค่า, UAC cancel, verify fail, pending ตอนเปิด 3 แบบ, Helper หาย/ไม่ตรง hash, axe WCAG ผ่านทั้งแผงยืนยันและหลังสลับ)
- **E2E จริง (2026-12-12, ผู้ใช้กด UAC 3 ครั้ง, คืนค่าเดิมครบ)**: `RouteControl` ตัวจริง (ไม่ mock) จาก Node ปกติ → PowerShell `RunAs` → Helper: `setPrimary(Ethernet)` = `SWITCHED`, winner Wi-Fi→Ethernet (effective Wi-Fi 20→150, Ethernet 100), pending=true; `setPrimary(Wi-Fi)` ขณะค้าง = `PENDING_STATE`; `restore` = `RESTORED`, กลับ winner Wi-Fi, effective 20/100, pending=false
- **ตัวติดตั้งจริง + คลิกจริง (2026-12-12)**: `npm run build:win` ผ่าน (Helper + `.sha256` อยู่ใน `resources`, hash ตรง); ติดตั้ง silent per-user แล้วขับหน้าต่างแอปที่ติดตั้งด้วย `scripts/verify-m8-app-click.mjs <dir> accept` (Playwright `_electron`, คลิกจริง, UAC จริง): ป้ายเส้นหลักตรงกับ Routing Table จริง → คลิก "ตั้ง Ethernet เป็นเส้นหลัก" → ยืนยัน → ป้ายย้ายเป็น Ethernet, winner จริงเปลี่ยน + state ค้าง, ข้อความสำเร็จ + ปุ่มคืนค่าแสดง → คลิก "คืนค่าเดิม" → กลับ Wi-Fi, state หาย, effective กลับ 20/100 ตรงเดิม (ผ่านทั้งหมด)
- **กดปฏิเสธ UAC จริง (ผ่านแล้ว หลังแก้บั๊ก)**: สองรอบแรกมีการกด Yes ภายใน ~3–4 วินาที (สลับเส้นจริง พี่คืนค่าด้วย `restore`) ส่วนรอบที่สามน้องกด No แต่แอปไม่ขึ้นข้อความยกเลิก → พบบั๊ก: `defaultRunElevated` ใช้ `Start-Process` แล้วเช็ก `$_.Exception.NativeErrorCode -eq 1223` แต่ `Start-Process` ห่อ error เป็น `InvalidOperationException` ที่ `NativeErrorCode` ว่างและ `InnerException` เป็น null จึงไม่มีทางอ่านรหัสจริง (พิสูจน์ด้วยไฟล์ที่ไม่มีอยู่) ทำให้การปฏิเสธถูกรายงานเป็น `FAILED` ทั่วไป; **แก้**: เปลี่ยนเป็น `Process.Start` กับ `ProcessStartInfo{Verb='runas'}` และเดินไล่ chain ของ exception หา `Win32Exception` (พิสูจน์ว่ามีที่ระดับ 1 ของ `MethodInvocationException`); เพิ่ม `UAC_TIMEOUT` เมื่อไม่ตอบ UAC ภายใน 120 วินาที (prompt อาจยังเปิดอยู่ ถ้าอนุมัติทีหลังการเปลี่ยนจะโผล่ในสถานะ/แถบค้าง); เพิ่มเทส 4 ข้อ (รัน PowerShell จริงกับ exception chain 1223/5/2/ไม่มี Win32, สคริปต์ยกสิทธิ์กับไฟล์ที่ไม่มีอยู่, การ quote, timeout) — หลังแก้และติดตั้งใหม่ ผู้ใช้กด No ใน `decline`: ข้อความยกเลิกขึ้นใน 2 วินาที, ไม่มีอะไรเปลี่ยน, Metric เดิมครบ (ผ่าน)
- ข้อสังเกต (ถึงผู้พัฒนา): เทสเดิมไม่เจอบั๊กนี้เพราะ inject `runElevated` ปลอม ไม่เคยรันสคริปต์ PowerShell จริง; ควรทดสอบ "ชั้นที่ไม่ผ่าน mock" ด้วยคนกด UAC จริงเสมอเมื่อแตะ path ยกสิทธิ์
- แอปติดตั้งค้างไว้ที่ `%LOCALAPPDATA%\Programs\twinether` (ถอดได้ด้วย `Uninstall TwinEther.exe /S`)

## หลักฐาน Spike

- [x] อ่าน Metric/Route จริง (read-only) ผ่าน
- [x] `--set` จริง ด้วย Admin (UAC กดโดยผู้ใช้ 2026-12-12): **Wi-Fi** (ifIndex 2) interface metric 10→200 สำเร็จ rc=0, effective 20→210 ทำให้ Ethernet (100) เป็นเส้นหลักตามคาด (ตรวจจาก Forward Table: interface+route metric)
- [x] `--restore` จริง: กลับ 10/manual, effective 20 ตรงเดิมทุกค่า; state ไฟล์ถูกเขียนก่อน Set
- [x] รอบพิสูจน์ที่เหลือ (2026-12-12 09:25, Admin อีกรอบ, คืนค่าเดิมครบ `FINAL: interface 10, manual, effective 20`):
  - `SitePrefixLength = 0` **ไม่จำเป็นบนเครื่องนี้**: `--no-prefix-fix --set` และ `--restore` ผ่าน rc=0 (ไม่ใส่ก็ได้; คงไว้ใน Helper เพราะไม่เสียหายและเอกสาร API ระบุเป็น quirk ของ IPv4 — ถือเป็น defensive, ไม่ใช่ข้อบังคับที่พิสูจน์แล้ว)
  - `GetBestRoute2` ยืนยันเส้นจริง: ก่อน index 2 (Wi-Fi) → หลัง Set index 15 (Ethernet) → หลัง Restore index 2 อีกครั้ง; Socket ใหม่หลังสลับใช้ source `198.51.100.100` (Ethernet) แทน `192.0.2.171` (Wi-Fi) (IP ตัวอย่างสำหรับเอกสาร)
  - Restore เคส `automatic=true`: `--set-auto` ได้ automatic=True (metric 45 / effective 55) → `--set 200` → `--restore` กลับ automatic=True metric 45 ตรงเดิม → restore ต้นฉบับกลับ manual 10
  - ผลต่อ Connection: Socket TCP เดิมที่เปิดก่อนสลับ **ยังส่ง/รับได้** (HTTP 200) และ Socket ใหม่ก็ใช้ได้
  - ดู "รอบทดสอบเพิ่ม" ด้านล่างสำหรับ Connection ยาว/โหลดหนัก
  - Internet สะดุด: Ping 1.1.1.1 ทุก 200ms รวม 413 ครั้งตลอดการทดสอบ (set/restore รวม 8 ครั้ง) มี Timeout 4 ครั้ง (timeout 800ms) กระจุกที่ช่วงสลับ = สะดุดไม่เกินราว 1 วินาทีต่อช่วง; ไม่มีเน็ตหายต่อเนื่อง (วัดจากเครื่องเดียว ช่วงไม่มีโหลด)

### รอบทดสอบเพิ่ม (2026-12-12 09:34–09:50, Admin, คืนค่าเดิมครบทุกรอบ: `idx2 10 manual / idx15 50 manual`)

- [x] **โหลดหนักตอนสลับ**: ดาวน์โหลด 215 MB (HTTPS, ~8–13 MB/s) ผ่าน Wi-Fi; ตั้ง Wi-Fi metric 10→200 ที่วินาทีที่ 8 และคืนที่ 20 → ดาวน์โหลด **ไม่สะดุด ไม่ error** และตัวนับ byte ของ Wi-Fi ยังไหลต่อเนื่อง (Ethernet ~0) = Connection ที่เปิดอยู่ **ยังออกเส้นเดิมจนจบ** ไม่ย้ายตามเส้นหลักใหม่ (ความเร็วลดนิดหน่อยช่วงสลับ ~10→7.5 MB/s แล้วกลับ). ผลคือ Metric ย้ายเฉพาะ Connection **ใหม่**
- [x] **ถอดสาย/Adapter หายระหว่างสลับ** (จำลองด้วย `Disable-NetAdapter` Ethernet ขณะตั้ง Wi-Fi metric 200): Route ตกกลับไปเส้นที่เหลือและ ping สำเร็จ; `--set` กับ Adapter ที่ถูก Disable ได้ error สะอาด "Interface GUID not found" rc=1 และ **ไม่เขียน state**; เปิด Adapter กลับขึ้นภายใน ~3 วินาที
- [x] **Helper ถูกฆ่ากลางทาง** (`TWINETHER_CRASH_AT`, exit 99): (a) ฆ่าหลังบันทึก state ก่อน Set → `--pending` ได้ `differsFromCurrent=false`, `--restore` ผ่านและลบ state (b) ฆ่าหลัง Set → Interface ค้างที่ 200, `--pending` ได้ `differsFromCurrent=true`, `--restore` กลับ 10/manual และลบ state = กู้ตอนเปิดแอปครั้งต่อไปทำงานได้
- [x] **State เสียต้องปฏิเสธ**: ไฟล์ขาดฟิลด์/JSON ถูกตัด → `--restore` rc=1 และ Interface ไม่เปลี่ยน; `--set` รอบสองด้วย state file เดิมที่ยังค้างถูกปฏิเสธและ state ไม่ถูกเขียนทับ (บั๊กที่ triage พบแล้วแก้: strict parse, เขียนแบบ temp+rename, ห้ามทับ state ค้าง, restore ตรวจผลก่อนลบ state)
- Ping 1.1.1.1 ทุก 250ms รวม 554 ครั้ง Timeout 9 ครั้ง กระจายตามจุดสลับ/Disable/Enable ไม่มีช่วงหายต่อเนื่อง

### ข้อค้นพบที่กระทบการออกแบบ

1. **Connection เดิมไม่ย้ายเส้น**: ข้อความ Confirm ต้องบอกว่า "Connection ที่เปิดอยู่ (เช่น ดาวน์โหลดยาว, เกม, Session เดิม) จะยังใช้เส้นเดิมจนปิด เฉพาะ Connection ใหม่เท่านั้นที่ใช้เส้นที่เลือก" ไม่ใช่ "Connection จะหลุด". การสลับด้วย Metric จึงไม่ใช่ failover ทันที ถ้าเส้นเดิมตาย Connection เก่าจะค้างจนหมดเวลา (เกี่ยวกับ M9)
2. **ค่า Metric เป็น runtime ไม่ถาวร**: ไม่มี `InterfaceMetric` ใน Registry ของทั้งสอง Interface และหลัง Disable/Enable Adapter ค่า manual 50 ของ Ethernet กลายเป็น automatic 25 เอง (คืนได้ด้วย snapshot) → แอปต้องอ่านค่าจริงจาก Windows ตอนเปิดและเป็นระยะ ห้ามเชื่อว่าสิ่งที่ตั้งไว้ยังอยู่ (Adapter รีเซ็ต/Driver reload/Sleep อาจล้าง) และต้องแสดงว่า "เส้นหลักตอนนี้" จากข้อมูลจริง
3. **Snapshot ต้นฉบับอาจเป็นค่า runtime** ที่ไม่มีใน Registry: Rollback คือคืน "ค่าที่เห็นก่อนแก้" ไม่ใช่ "ค่าที่ผู้ใช้ตั้งถาวร"
4. กฎ Helper ที่พิสูจน์แล้วใน Spike และต้องยกไปใช้: Parse state แบบเข้มงวด, เขียน state แบบ atomic, ปฏิเสธเมื่อมี state ค้าง, ตรวจผลหลัง restore ก่อนลบ state, `--pending` เป็นจุดตัดสินใจ "ต้องกู้ไหม" ตอนเปิดแอป
5. จำลองการถอดสายด้วย Disable ไม่เหมือนถอดสายจริงเสียทีเดียว (Disable ทำให้ Interface ถูกสร้างใหม่; ถอดสายจริงอาจคง Interface ไว้) — ข้อ 2 จึงเป็นขอบเขตเลวร้ายสุด
