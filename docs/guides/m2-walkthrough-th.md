# M2 — อ่าน network adapter แล้วจำรายการที่เลือก

`list_interfaces()` ใน `rust/network-agent/src/discovery.rs` ไม่รับ argument และคืน `Result<Vec<NetworkInterface>>` ฝั่ง Rust เรียกฟังก์ชันนี้ตอน Electron ส่งคำสั่งขอรายการหรือรายละเอียด adapter ผ่าน JSONL

Windows ให้ข้อมูลสองชุด `GetAdaptersAddresses` อ่าน IPv4, gateway และ DNS ส่วน `GetIfTable2` ให้ชื่อ ประเภท สถานะ และ GUID ของ interface รวมถึงรายการที่ไม่มี IP พี่ใช้ LUID เป็นตัวจับคู่สองชุดในรอบที่อ่าน ส่วน GUID ใช้เป็น ID ในไฟล์ config เพราะชื่อเปลี่ยนได้

`read_addresses()` จอง buffer ให้ตรง alignment ของโครงสร้าง Windows ถ้าขนาดไม่พอ Windows จะส่งขนาดที่ต้องการกลับมา แล้ว Rust ลองจองใหม่ Pointer ที่ Windows คืนมาชี้อยู่ใน buffer เดิม Rust จึงคัดค่าที่จะเก็บเป็น String ของตัวเองก่อนคืนผล พอโค้ดออกจากฟังก์ชัน buffer ก็ถูกคืนได้โดยที่ผลลัพธ์ยังใช้งานได้

เมื่อกดเลือก adapter ในหน้า React ข้อมูลเดินผ่าน Preload ไป Main Main ตรวจว่าแต่ละ ID เป็น GUID เขียน JSON ลงไฟล์ชั่วคราว แล้ว rename ทับไฟล์จริงใน `app.getPath('userData')` เพื่อให้ไฟล์เดิมยังอยู่ถ้าการเขียนรอบใหม่ล้มเหลว

## ทดสอบ Disable/Enable

ผลล่าสุด: ผู้ใช้ยืนยันว่าเทสต์กับ adapter จริงผ่านเมื่อ 2026-12-03

ใช้ Windows ที่มี adapter สำรองและมีสิทธิ์ admin เปิด TwinEther แล้วเลือก adapter นั้นไว้ บันทึก GUID จาก `Get-NetAdapter` จากนั้น Disable adapter สำรองและกด Refresh ใน TwinEther เช็กว่าแอปยังตอบสนอง แล้ว Enable และ Refresh อีกครั้ง GUID และ checkbox ต้องกลับมาเป็นรายการเดิม
