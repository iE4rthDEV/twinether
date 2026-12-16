# Portal DNS เมื่อใช้ Wi-Fi และ Ethernet พร้อมกัน

สถานะ: สอบสวนและทดลองบนเครื่องจริงแล้ว; ผู้ใช้เลือกให้ทำงานตลอดแม้ปิด TwinEther และหลัง boot; ทำงานจริงแล้วผ่าน Scheduled Task (SYSTEM) และ Helper ดูผลตรวจใน docs/acceptance/portal-dns-acceptance-th.md

## ปัญหาและหลักฐาน

IP ภายในในตัวอย่างด้านล่างใช้ช่วง IP ที่สงวนไว้สำหรับเอกสาร

- Wi-Fi `Golden House Suk50` กับ Ethernet เชื่อมต่อพร้อมกัน; หน้า portal ได้ `ERR_CONNECTION_CLOSED`.
- คำถาม DNS `portal.ddnsthailand.com` จากฝั่ง Ethernet ไป 8.8.8.8 และ 1.1.1.1 ตอบ `203.0.113.10`; HTTPS ไปที่อยู่นี้ไม่สำเร็จ. คำถามผ่าน Wi-Fi ไป DNS gateway ตอบ `192.0.2.1`.
- Wi-Fi รับ DNS ผ่าน DHCP อยู่แล้ว; Ethernet ตั้ง DNS แบบ manual. การรับ DNS ผ่าน DHCP จึงไม่รับประกันว่า Windows จะใช้คำตอบจาก Wi-Fi สำหรับ portal เมื่อมีหลาย interface.
- เพิ่ม NRPT เฉพาะชื่อ portal ไปยัง DNS `192.0.2.1`, นำรายการ hosts ชั่วคราวออก, logout แล้วผู้ใช้ login ผ่าน; หลัง login ตรวจ HTTP connectivity ผ่าน source ของทั้งสอง interface สำเร็จ. จบรอบลบกฎทดลองและคืน hosts สำเร็จ.
- ยังไม่พิสูจน์กลไกที่ Wi-Fi ตอบคำถามไป public DNS ด้วย IP gateway หรือพฤติกรรม DNS/เบราว์เซอร์ทุกแบบ. ตัวเลข IP เป็นข้อมูลที่สังเกต ณ เวลาทดสอบ ไม่ใช่ค่าคงที่สำหรับทุกเครือข่าย.

## ข้อจำกัดของแนวทาง

- NRPT เป็น policy ระดับเครื่อง ไม่ได้ผูก SSID อัตโนมัติ ต้องมีตัวจัดการติดตาม interface และปรับกฎเมื่อเครือข่ายเปลี่ยน. Secure DNS ของ browser อาจไม่ใช้ Windows DNS policy ต้องตรวจแยก.
- SSID ปลอมได้; SSID, gateway และ DNS เป็นเพียงเงื่อนไขจับคู่ ไม่ใช่การยืนยันตัวตนเครือข่าย. ห้ามเชื่อ redirect หรือเนื้อหาจาก open Wi-Fi เพื่อขอสิทธิ์ Admin หรือสร้างกฎเองโดยไม่มีการตั้งค่าจากผู้ใช้.
- DNS ชี้ไป server ที่ค้นพบไม่ได้รับประกันว่าจะไปผ่าน interface ที่ต้องการเมื่อ subnet ซ้ำหรือ route เปลี่ยน ต้องตรวจ route และความเชื่อมโยงกับ interface แล้วไม่เปิดกฎถ้าพิสูจน์ไม่ได้.
- รายการ hosts `# TwinEther temporary portal` ยังมีอยู่และอาจบดบังผลทดสอบ DNS; การย้ายออกต้องตรวจ ownership และคืนค่าหากขั้นตอนล้มเหลว ห้ามเขียนทับไฟล์ hosts ทั้งไฟล์หรือแตะรายการอื่น.

## แนวทางที่ใช้จริง

1. ผู้ใช้กำหนดชื่อ portal และเครือข่ายที่ไว้ใจเอง; ตรวจรูปแบบข้อมูลและแสดง interface/DNS ก่อนเปิด ไม่ hardcode SSID หรือ IP ลงในผลิตภัณฑ์.
2. กฎมี ownership ที่ตรวจได้ (marker, ID, DisplayName, fingerprint) และบันทึก state ในโฟลเดอร์ที่ป้องกันด้วย DACL ก่อนเปลี่ยนระบบ; อ่านกลับและตรวจผลหลังสร้าง/ลบ. ถ้าพบกฎซ้อนหรือถูกแก้จากภายนอกจะหยุดเป็น `recovery-conflict` ไม่ลบของคนอื่น.
3. กรณี Wi-Fi หลุด, เปลี่ยน DNS/AP, sleep/resume, process ถูก kill, restart, uninstall และกู้ไม่สำเร็จ ถูกจัดการใน Helper (`portal_control.ps1`) และตรวจรับแล้วตามผลใน acceptance doc.
4. งานเบื้องหลังรันเป็น Scheduled Task (SYSTEM) ที่เริ่มตอน boot, ทุก 1 นาที และเมื่อเกิด event เครือข่าย ทำงานได้แม้ปิดแอป; notification ส่งผ่าน notifier ใน user session และเก็บสถานะให้อ่านย้อนหลัง.
5. การทดสอบ: mock และ failure injection ในเทส, ทดสอบเครื่องจริงรายรอบตาม AGENTS.md; browser Secure DNS ตรวจแยกและไม่ถือว่ารับประกันทุก browser.

## ยังไม่ยืนยัน

- กฎ NRPT ไม่รับประกันแก้ทุก browser หรือทุก DNS topology; ผลทดสอบ login ที่ผ่านเป็นหลักฐานเฉพาะเครื่องและเครือข่ายที่ทดสอบ.
- กรณีไฟดับกลางการเปลี่ยนกฎ, subnet ซ้ำหรือ route เปลี่ยนกลางทาง และ notification ที่ถูกปิดใน Windows ยังไม่ได้ทดสอบบนเครื่องจริง.
