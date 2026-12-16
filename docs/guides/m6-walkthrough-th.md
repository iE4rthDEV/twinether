# M6 — Packet Loss, Captive Portal และ Event Log

เปิด TwinEther เลือก adapter แล้วกด **เริ่มติดตาม** (Start monitoring) จะได้เพิ่มสามอย่างต่อการ์ด: ค่า Packet Loss % ของ Gateway, สถานะ Captive Portal (หน้า Login ของ Wi-Fi หอ/โรงแรมที่ดักเน็ตไว้) และรายการ Event Log ว่าการ์ดหรือ Gateway/Internet ล่มและกลับมาตอนไหน ไม่ต้องใช้สิทธิ์ Admin ผลตรวจรับอยู่ที่ [ตรวจรับ M6](../acceptance/m6-acceptance-th.md)

## Captive Portal: ถาม HTTP ธรรมดา ไปที่ endpoint ที่รู้คำตอบ

`captive.rs` ใน `network-probe` ยิง `GET /connecttest.txt` ไปที่ `www.msftconnecttest.com` ผ่านพอร์ต 80 แบบ **HTTP ธรรมดา ไม่ใช่ HTTPS** เหตุผลเชิงออกแบบ (โค้ดแสดงแค่ว่าใช้ `http://` พอร์ต 80 ไม่ได้เขียนเหตุผลไว้) คือ portal ดัก HTTP แล้วเด้งไปหน้า Login ได้ แต่กับ HTTPS มันปลอม certificate ไม่ได้ เราจึงได้ error ที่แยกไม่ออกว่าเป็น portal หรือเน็ตเสีย และเรารู้ล่วงหน้าว่าถ้าเน็ตปกติ body ต้องเป็น `Microsoft Connect Test` ตรงตัว

`detect()` อ่านคำตอบผ่าน `http::read_response()` แล้วแยกเป็น:

- HTTP 200 และ body ตรงตัว: `not_detected` (ไม่พบ portal)
- HTTP 301/302/303/307/308 ที่มี `Location` ใช้ได้: `login_required` (เหตุผล `http_redirect`)
- HTTP 511 (Network Authentication Required): `login_required` เหมือนกัน
- HTTP 200 แต่ body ไม่ตรง, หรือ status อื่นเช่น 503: `unknown`

**Unknown ไม่ใช่ความล้มเหลว** เพราะเราเห็นแค่ "คำตอบแปลก" ไม่ได้เห็นหลักฐานว่าต้อง Login จึงไม่ฟันธง `timeout`, DNS ของ endpoint พัง หรือ error ฝั่งเครื่องเราใน `classify()` ของ Agent ก็ลงเป็น `unknown` เช่นกัน ไม่เคยกลายเป็น `login_required` หรือ offline

อีกสองเรื่องที่ตั้งใจทำ: **ไม่ตาม redirect** และไม่อ่านหน้า portal เพราะอาจมี cookie หรือ token ใน `Location` ถ้า status ไม่ใช่ 200 `parse_response()` คืน body ว่างทันที ส่งออกไป UI ได้แค่ hostname ของ portal ที่ผ่านการกรอง (ไม่รับ IP, userinfo หรือ hostname เดียวกับ endpoint) และ response ที่ Location ซ้ำ, framing กำกวม หรือใหญ่เกิน 16 KB จะเป็น error ทันที

## ทำไม probe ต้องผูก interface

ถ้าไม่ผูก Windows จะส่ง request ออกทาง Default Route แล้วเราจะรายงานผล portal ของการ์ดผิดใบ `request()` จึงใช้ `binding::connect()` ตัวเดียวกับ [M5](m5-walkthrough-th.md) (bind Source IPv4 + `IP_UNICAST_IF`) deadline รวม 5 วินาที และ `Cancellable` ที่เช็คว่ายังเป็น session เดิมก่อนและหลังตรวจ ตัว `ProbeScheduler` ฝั่ง Main ยังทิ้งผลที่ session ไม่ตรงหรือ `routeEpoch` เก่ากว่าค่าปัจจุบัน

`failure.rs` ช่วยแยกว่า error ไหนเป็นความผิดของเส้นทางจริง: เฉพาะ error ที่ถูกติดป้าย `NetworkFailure` ผ่าน `transport()` (เช่น timeout, connection refused/reset) เท่านั้นที่เป็น `network_failure` ที่เหลือรวม bind พลาด, TLS init พลาด และ error ที่ไม่รู้จัก ตกเป็น `local_error` ซึ่งตรงกับกฎของโปรเจกต์ที่ไม่นับ error ฝั่งเครื่องเราเป็นเน็ตล่ม

## Packet Loss: ping Gateway แล้วนับในหน้าต่างเวลา

ไม่มี probe ใหม่สำหรับ loss ใช้ผล ICMP ไป Gateway ตัวเดิมของ [M4](m4-walkthrough-th.md) (`gateway.rs`) แล้วให้ `PacketLossWindow` ใน `src/renderer/src/lib/packet-loss.ts` นับเอง:

- เก็บเฉพาะผลที่ `reachable` (สำเร็จ) กับ `no_reply`/`unreachable` (นับว่าหลุด) สถานะอื่นและ IPC error ไม่ถูกนับเป็น packet หลุด
- หน้าต่าง 120 วินาที (`WINDOW_MS`) เก็บสูงสุด 24 รายการ (`CAPACITY`) สูตรคือ `failed / sent * 100` เช่น หลุด 2 จาก 10 ได้ 20%
- **Warm-up**: ถ้า `sent` ยังไม่ถึง `MINIMUM` (10) จะคืน `percent: null` (แสดงเป็น Unknown) เพราะ 1 ping พลาดจาก 1 ครั้งไม่ใช่ 100% loss ที่เชื่อถือได้ แต่ 0% ปลอมตอนไม่มีข้อมูลก็แย่พอกัน
- ผล Gateway ที่เก่ากว่า 15 วินาที (`STALE_MS`) ก็ได้ `null` เช่นกัน
- window รีเซ็ตเมื่อ `interfaceId`, IPv4 หรือ Gateway เปลี่ยน (ใช้เป็น key) และล้างเมื่อผลเป็น `disconnected` กันไม่ให้ผลของเครือข่ายเก่ามาปนกับใหม่

## Event Log: 500 รายการ ล้างเมื่อ Start สำเร็จ

`NetworkEventLog` ใน `network-events.ts` เป็น state machine ต่อ session ค่าแรกที่เห็นเป็นแค่ **baseline** ไม่สร้าง event จะมี event เมื่อสถานะเปลี่ยนจริงเท่านั้น: `connected`/`disconnected`, `gateway_lost`/`gateway_restored`, `internet_lost`/`internet_restored` ข้อมูลที่เป็น `unknown` หรือยังไม่รู้ ไม่นับเป็นล่ม และผลที่ `checkedAt` เก่ากว่าตอน session เริ่มหรือการ์ดเพิ่งเปลี่ยน ก็ถูกข้าม สถานะ link อ่านจาก Traffic ก่อน (อัปเดตทุกวินาที) ไม่รอ Discovery ที่อาจเก่าถึง 15 วินาที

`append()` ต่อรายการแล้ว `slice(-500)` (`EVENT_LOG_LIMIT`) เก็บ 500 รายการล่าสุด `event-log.tsx` แสดงใหม่สุดก่อนด้วย `[...events].reverse()` และโชว์ตัวนับ `n / 500`

เรื่อง reset อยู่ใน `useNetworkEvents()`: กด Stop แล้วเรียก `stop()` ซึ่ง **ไม่ล้าง events** เลยดูย้อนหลังได้ ส่วน `start()` ซึ่งล้างรายการเรียกเมื่อมี session ใหม่ (`sessionId`, เวลาเริ่ม หรือชุด adapter เปลี่ยน) จึงล้างเฉพาะตอน Start สำเร็จ ตามที่ตรวจรับระบุไว้

## เช็คด้วยตัวเอง

1. เปิดสองการ์ดแล้วดู Packet Loss: ต้องเป็น Unknown จนครบ 10 probe ก่อน แล้วค่อยเป็น %
2. ถอดสาย LAN หรือปิด Wi-Fi แล้วดูว่ามี `disconnected` ใน Event Log และ window ของการ์ดนั้นเริ่มนับใหม่ตอนกลับมา
3. กด Stop ดูว่ารายการยังอยู่ แล้วกด Start ใหม่ รายการต้องล้าง
4. รัน `npm run test:probe` เพื่อดู test ของ `detect()` (ครบทั้ง 200, redirect, 511 และ response ผิดรูป) ถ้าอยากเห็น portal จริง ให้ใช้เครือข่ายที่มี portal โดยไม่ต้อง Login แล้วดูว่าการ์ดนั้นเป็น Login Required ขณะการ์ดอื่นยังปกติ
