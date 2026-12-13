# M7 Package: หลักฐานตรวจรับ

สถานะ: **ผู้ใช้ปิด M7 แล้ว** (2026-12-12) ตามหลักฐานเท่าที่ทำได้บนเครื่องนี้; ข้อจำกัดที่ยอมรับและข้อค้างอยู่ด้านล่าง

## Build และติดตั้ง

- `npm run build:win` ผ่าน ได้ `dist/twinether-0.1.0-setup.exe` (NSIS x64, per-user, ไม่ sign)
- `network-agent.exe` อยู่ใน `resources/` ของตัวติดตั้ง และ `src/main/index.ts` ใช้ `process.resourcesPath` เมื่อ packaged
- ติดตั้ง silent (`/S`) บนเครื่องพัฒนาที่ `%LOCALAPPDATA%\Programs\twinether` โดยไม่ใช้ Administrator

## ผลที่ผ่านแล้ว (บนตัวที่ติดตั้ง)

- เปิดแอปด้วย PATH ที่ตัด Node/Rust ได้ และ Agent ถูกเรียกจาก `resources\network-agent.exe`
- ปิดหน้าต่างแล้วไม่มี process TwinEther/network-agent ค้าง
- `scripts/verify-m6-live.mjs` ชี้ไปที่ตัวติดตั้ง (userData แยก): Ethernet + Wi-Fi ได้ Internet OK แยกการ์ด, Portal ไม่พบ, Packet Loss 0/10 ทั้งสองการ์ด, ไม่มี page error

- Wi-Fi disconnect บนตัวติดตั้ง (`scripts/verify-m7-wifi-drop.mjs`, `netsh wlan disconnect` ไม่ใช้ Admin, คืนค่าด้วย connect ใน finally): Wi-Fi เป็น "การ์ดออฟไลน์"/Adapter Offline, Ethernet ยังรับข้อมูลและ Internet OK, Summary เป็น 1/2 การ์ด; ต่อกลับแล้ว Wi-Fi กลับ Internet OK ทั้งสองการ์ด, Wi-Fi ต่อกลับจริง, ไม่มี process ค้างหลังปิด
- Ethernet disconnect บนตัวติดตั้ง (`scripts/verify-m7-ethernet-drop.mjs`, ผู้ใช้ถอด/เสียบสาย LAN เอง): Ethernet เป็น "การ์ดออฟไลน์"/Adapter Offline ภายในประมาณ 13 วินาที, Wi-Fi ยัง Internet OK; เสียบกลับแล้ว Ethernet กลับ Internet OK, ไม่มี process ค้างหลังปิด
- DNS failure บนตัวติดตั้ง (`scripts/verify-m7-dns-block.mjs` + helper Admin ชั่วคราว, ผู้ใช้กด UAC เอง): บล็อก UDP/TCP remote port 53 เฉพาะ `network-agent.exe` ที่ติดตั้ง; ทั้งสองการ์ด DNS "ไม่ตอบ" และ Internet Timeout ภายใน ~12 วินาที แต่ Gateway ยังตอบ และการ์ดยังรับข้อมูล ไม่ถูกแสดงเป็น Adapter Offline; ลบกฎแล้วกลับ DNS OK/Internet OK ภายใน ~10 วินาที; กฎ Firewall ทดสอบเหลือ 0 (ตรวจซ้ำ) และไม่มี process ค้าง
- Uninstall (`Uninstall TwinEther.exe /S`, ไม่ใช้ Admin): exit 0, โฟลเดอร์ติดตั้งถูกลบ, รายการ Uninstall ใน HKCU หาย, ไม่มี shortcut เหลือ, ไม่มี process ค้าง; ที่เหลือคือ `%APPDATA%\\twinether` (ข้อมูลผู้ใช้/ค่า selection/theme ตาม default ของ NSIS ที่ไม่ลบข้อมูลผู้ใช้ และบนเครื่องนี้ปนกับข้อมูลจากรอบ dev) และ `%LOCALAPPDATA%\\twinether-updater\\installer.exe` (cache ของ electron-builder) — ตั้งใจไม่ลบ

## ข้อจำกัด

- เครื่องนี้ยังมี Node/Rust การตัด PATH ไม่เท่า VM/Windows สะอาดจริง ผู้ใช้เลือกติดตั้งเครื่องนี้เพราะใช้คนเดียว
- Failure Scenarios 16.1 ที่ยัง **Pending**: Captive Portal หมดอายุจริง (รอเหตุการณ์ตามข้อค้าง M6)
- ตัวติดตั้งถูกถอดออกจากเครื่องนี้แล้ว (ติดตั้งซ้ำจาก `dist/twinether-0.1.0-setup.exe`)
