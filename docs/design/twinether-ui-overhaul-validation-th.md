# ผลตรวจ TwinEther UI Overhaul

> ผลนี้เป็นของ UI เดิมที่ tag `ui-v1` ซึ่งถูกรื้อออกจาก `develop` แล้ว prototype, `test:ui` และสคริปต์ `verify-*-ui` ที่อ้างถึงดูได้จาก tag นั้น

ตรวจบน Windows x64 วันที่ 19 ธันวาคม 2026 สำหรับ [spec #37](https://github.com/iE4rthDEV/twinether/issues/37) และงาน #38–#47 โดยใช้ prototype ใน `src/renderer/prototype/` เป็นภาพอ้างอิง ไม่ใช่แหล่งข้อมูลจริงของแอป

## ผลที่ตรวจแล้ว

- `npm run typecheck` และ `npm run lint`: ผ่าน
- `npm test`: ผ่าน 109 tests; มีการอ่านข้อมูล adapter และตรวจเครือข่ายจริงแบบไม่เปลี่ยนค่าเครื่อง รวมทั้ง transaction fixture ที่ใช้ไฟล์ชั่วคราวและระบบจำลอง
- `npm run test:agent`: ผ่าน 10 tests; `npm run test:probe`: ผ่าน 18 tests; `npm run test:helper`: ผ่าน 31 tests
- `npm run test:ui`: ผ่าน dashboard, onboarding, preferences, storage failure, navigation และ session lifecycle ผ่าน preload bridge จำลอง; axe ผ่าน Light/Dark ที่ความกว้าง 1440, 1024 และ 768 px สำหรับหน้าภาพรวม และตรวจ onboarding/Settings เพิ่ม
- `node scripts/verify-m8-ui.mjs`: ผ่าน manual route, Portal DNS และ hosts migration ด้วย Helper จำลอง รวมผลล่าช้า, readback ไม่ได้, timestamp เสีย, Agent unavailable, UAC cancel/timeout จำลอง, conflict และ rollback failure; axe ตรวจ Portal และ route dialog ทั้งสองธีมตาม fixture
- `node scripts/verify-m9-ui.mjs`: ผ่าน Auto readiness, phase/recovery, manual lock, การหยุด monitoring เมื่อคืนค่าไม่ครบ และ flow ข้ามหน้าตั้งแต่ onboarding ถึง hosts migration ด้วย bridge จำลอง รวมการเข้ากู้ Auto/hosts เมื่อ Agent ไม่พร้อม
- `npm run build:win`: สร้าง Windows x64 installer และ unpacked app สำเร็จ; build นี้ไม่มี code-signing certificate
- `npm run test:live`: ผ่านกับ unpacked app และ user-data ชั่วคราว โดยตรวจ traffic, Gateway, DNS, Internet, Portal และ packet loss ผ่าน Agent จริงบนสอง interface พร้อมตรวจ navigation/theme/session; ไม่เปิด UAC และไม่เปลี่ยน Metric, Firewall หรือ hosts
- รีวิวโค้ดแยกมุม spec และ standards; แก้ประเด็น readback, ข้อมูลเก่า, polling ตอบสลับลำดับ และ Agent unavailable ที่พบ พร้อมตรวจซ้ำตามขอบเขตที่รีวิว

## ขอบเขตที่ยังไม่ได้ตรวจ

- ไม่ได้ติดตั้ง installer หรือกด UAC และไม่ได้ทดสอบการเปลี่ยน Interface Metric, Firewall, hosts, NRPT หรือ scheduled task บนระบบจริงในรอบนี้ การทดสอบจริงต้องขออนุญาตตามกติกาโครงการเป็นรายรอบ และถามความพร้อมก่อน UAC ทุกครั้ง
- ยังไม่ได้ตรวจด้วย screen reader จริงหรือเปลี่ยน Windows display scaling จริง; การตรวจความกว้างหน้าต่างและ axe ไม่ทดแทนสองข้อนี้
- installer ไม่ได้ลงลายเซ็นดิจิทัล Windows อาจแสดงคำเตือนเมื่อเปิดติดตั้ง; unpacked app นอก Program Files ไม่ใช่ protected install จึงไม่ใช้ยืนยัน privileged flows
