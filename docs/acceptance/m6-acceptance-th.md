# ตรวจรับ M6 Diagnostics — 2026-12-11

สถานะ: implement ครบและชุดทดสอบที่รันผ่าน แต่ **ยังไม่ปิด M6 DoD เครือข่ายจริงทั้งหมด**
เพราะยังไม่มีหลักฐาน session Wi-Fi หอหมดอายุเองแล้ว HTTP Redirect ในรอบนี้
M3 one-week ผู้ใช้ยืนยันเมื่อ 2026-12-11 ว่าใช้งานครบแล้ว (ไม่ได้ปิดด้วยหลักฐานจาก M6)

## พฤติกรรมที่ส่งมอบ

| ส่วน           | กติกา                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Packet Loss    | ICMP ไป Gateway ของการ์ดนั้น หน้าต่าง 120s, ขั้นต่ำ 10, สูงสุด 24 probe; failed/sent × 100                                            |
| Unknown        | ข้อมูลไม่พอ, Gateway result เก่าเกิน 15s, local/IPC error หรือยังตรวจไม่ได้; ไม่แสดง 0% โดยไม่มีหลักฐาน                               |
| Window reset   | Session ใหม่, IPv4/Gateway เปลี่ยน หรือ Traffic พบ Offline แม้ Discovery ยังไม่ทัน refresh                                            |
| Portal clear   | HTTP 200 และ body ตรงตัว `Microsoft Connect Test`                                                                                     |
| Login Required | HTTP 301/302/303/307/308 พร้อม Location ที่ใช้เป็น HTTP/relative URI ได้ หรือ HTTP 511                                                |
| Portal Unknown | Timeout, DNS/endpoint error, body ไม่ตรง, HTTP 5xx, malformed/truncated/oversized response หรือ Route/Source/Session เปลี่ยน          |
| Binding        | DNS UDP และ TCP HTTP ผูก Source IPv4/IP_UNICAST_IF และตรวจ constrained Route/Epoch/Source ก่อนรับผล ไม่มี unbound fallback            |
| ไม่ Login แทน  | ไม่ตาม Redirect, ไม่เปิดหน้า Login อัตโนมัติ, ไม่ส่ง credentials; IPC ไม่ส่ง Location/body/cookies                                    |
| Session        | ตรวจเฉพาะการ์ดที่ Monitoring สำเร็จ, Stop ยกเลิก polling/ละทิ้งผลเก่า, เปลี่ยนหน้า/ธีมไม่ตัด Session                                  |
| Event Log      | 500 รายการล่าสุด; Stop freeze, Start สำเร็จค่อยล้าง; baseline ใช้เวลา Start ACK จริง ป้องกันผล probe แรกเร็วกว่าการเริ่ม React effect |

## หลักฐานอัตโนมัติและ controlled network

- Node 57/57; Rust Agent 10/10, Shared Probe 15/15, Binding CLI 5/5; lint/typecheck/production build ผ่าน
- Packet Loss: 2/10 ได้ 20%, warmup/duplicate/out-of-order/error/stale/source/target/disconnect และ bounded memory ผ่าน
- Cadence ช้า: timeout ทั้งสองการ์ดทำให้ poll ช้ากว่า 5s; regression ผล fail ห่างกัน 8s จำนวน 10 ได้ 100% ภายใน 120s
- HTTP: fixed-length/chunked/EOF, exact body, Redirect/511, missing/unsafe/duplicate Location, malformed/truncated/oversized/ambiguous framing และ compressed content ผ่าน
- Bound-TCP loopback server: clear → Redirect ไป login → clear; ตรวจ Source/Interface จริงและยืนยันไม่ตาม Redirect; ไม่ใช่การจำลองเฉพาะ return value ของ parser
- Session/Route change ทิ้งทั้ง success/failure; IPC ก่อน Monitoring/foreign session/unselected interface/หลาย interface ต่อคำขอ/หลัง Stop ถูกปฏิเสธ
- Portal polling แยกแต่ละการ์ด, จำกัด 2, ไม่ซ้อนคำขอของการ์ดเดิม, poll หลังจบ +30s, silent peer ไม่ขวางอีกการ์ด, Stop/late reply/old epoch/IPC error ผ่าน
- Event Log: stress 2,000 transitions และ 48 ชั่วโมงตามเวลาจำลอง เหลือ 500; มีหลักฐาน Wi-Fi Disable/reconnect และ physical Ethernet unplug/replug จริงจากรอบ Event Log ก่อนหน้าใน brief

## UI และ packaged Windows

- UI mock ครบ Packet Loss warmup/loss, short Offline→Live ระหว่าง Gateway polls โดย Discovery ยัง Connected, ล้าง window แล้ว rewarm, แยกการ์ด, Portal Login Required/Unknown/recovery และ Session/navigation continuity
- ชุด Event Log UI เดิมผ่านซ้ำ: loss/recovery, Stop freeze, failed Start เก็บ log, successful Start ล้าง และ navigation
- axe WCAG A/AA/2.1 AA ผ่าน Light/Dark ที่ 1440/1024/768; ตรวจ Login Required เพิ่ม ไม่มี horizontal overflow/page errors
- ภาพ UI จับหลัง animation จบจริง ไม่ใช้ผล axe จากเนื้อหาที่ opacity ยังเป็น 0; fake clock ของ test runner แยกจาก native animation timeline
- Packaged บน Ethernet + TP-Link Wi-Fi: HTTPS Internet OK ทั้งคู่, Portal HTTP 200/expected content ทั้งคู่ และ Packet Loss เก็บครบ 10 probe ตามเวลาจริง แสดงค่าจากผล ICMP จริงได้ทั้งสองใบ
- ใช้ app config ทดสอบแยก, เปลี่ยนหน้า/ธีมและ Stop ผ่าน; ไม่แก้ Routing/Metric/DNS/Firewall หรือปิดการ์ดในรอบนี้
- ตัวแอป: `dist/m6-diagnostics/win-unpacked/TwinEther.exe`; ยังเป็น unpacked ไม่ใช่งาน Installer/Clean Windows ของ M7

## ข้อจำกัดการตรวจรับที่ยังเปิด

- **Closed — natural Portal expiry (2026-12-12):** Wi-Fi หอหมดอายุจริง; `scripts/verify-m6-portal-expiry.mjs` (read-only, ไม่ Login/ไม่แตะเครือข่าย) บน `dist/m6-diagnostics/win-unpacked` เห็นการ์ด Wi-Fi = Captive Portal `HTTP 302` → Login Required (Internet Probe Failed, Gateway เข้าถึงไม่ได้, Loss Unknown 8/8) ขณะที่ Ethernet = HTTP 200 ไม่พบ Portal และ Internet OK แยกตาม Interface ถูกต้อง; ภาพ `docs/screenshots/m6-portal-expiry-live.png` (local); หลังผู้ใช้ Login Portal ใหม่ รันสคริปต์ซ้ำ: ทั้งสองการ์ด HTTP 200 ไม่พบ Portal และ Internet OK (recovery จริงผ่าน); ภาพก่อน Login `m6-portal-expiry-live-before.png`, หลัง Login `m6-portal-expiry-live.png` (local)
- Event Log ข้ามวันผ่านด้วย logical-time stress ไม่ใช่ literal overnight soak; Literal overnight soak ผู้ใช้ตัดสินใจ 2026-12-11 ว่าทำไม่ได้ (ต้องปิดคอมพิวเตอร์) จึงไม่เก็บหลักฐานนี้ และไม่นับเป็นข้อค้าง
- ไม่ Login/logout Portal หรือเปลี่ยนระบบเครือข่ายเพื่อบังคับ expiry แทนผู้ใช้

## รันซ้ำ

```powershell
npm run build:agent
npm test
npm run test:agent
npm run test:probe
npm run test:binding
npm run lint
npm run test:ui
npm run test:live
```

`test:ui` ถูกถอดออกพร้อม UI เดิมแล้ว ดูได้ที่ tag `ui-v1`; ตอนตรวจใช้ Microsoft Edge ที่ติดตั้งใน Windows และ backend fixtures ไม่มีการตัดเครือข่ายจริง
`test:live` ต้องมี package M6 และสองการ์ดที่เชื่อมต่อ/ออก endpoint ได้ ใช้ config แยกและปิด app ทดสอบเมื่อจบ
ใช้ `npm run test:live -- <path-to-exe>` เพื่อระบุ package อื่น

อ้างอิง Endpoint: [Microsoft NCSI overview](https://learn.microsoft.com/en-us/windows-server/networking/ncsi/ncsi-overview)
