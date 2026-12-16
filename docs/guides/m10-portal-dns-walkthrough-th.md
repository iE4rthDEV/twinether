# M10 — Portal DNS: กฎ NRPT ต่อ hostname ของ captive portal

ใช้ Wi-Fi กับ Ethernet พร้อมกัน แล้วหน้า login ของ Wi-Fi สาธารณะเปิดไม่ขึ้น เพราะ Windows ถาม DNS ผิดเส้น ฟีเจอร์ Portal DNS แก้ด้วยการสร้างกฎ **NRPT** (Name Resolution Policy Table ตารางที่บอก Windows ว่า namespace ไหนให้ถาม DNS server ตัวไหน) หนึ่งกฎต่อหนึ่ง hostname ของ portal ตัวอย่างหลักฐานจริงอยู่ที่ [design](../design/portal-dns-design-th.md) และผลตรวจรับอยู่ที่ [acceptance](../acceptance/portal-dns-acceptance-th.md) การแก้ต้องใช้สิทธิ์ Admin ผ่าน Helper (`metric-helper.exe`) ตัวแอปหลักยังรันเป็น user ธรรมดา

## ปัญหา: hostname เดียว สองคำตอบ

Design doc บันทึกว่า hostname ของ portal ถูกถามจากฝั่ง Ethernet ไป public DNS แล้วได้ IP ที่ใช้ไม่ได้ (ในตัวอย่างคือ `203.0.113.10`) แต่ถามผ่าน DNS ของ Wi-Fi ได้ `192.0.2.1` ที่เป็นหน้า login จริง ต่อให้ Wi-Fi รับ DNS จาก DHCP อยู่แล้ว Windows ก็ไม่รับประกันว่าจะใช้คำตอบของ Wi-Fi กฎ NRPT จึงบังคับให้ถามเฉพาะ hostname นี้ไปที่ DNS ของ Wi-Fi

ทำไมต้องจำกัดที่ hostname เดียว: NRPT เป็น policy ระดับเครื่อง ไม่ผูก SSID เอง ถ้าใช้ namespace กว้าง (เช่น `.` หรือทั้งโดเมน) การตั้งค่าของเราจะไปแตะการค้นหาชื่ออื่นทั้งเครื่อง ฟังก์ชัน `Has-PolicyConflict` จึงปฏิเสธเมื่อมีกฎอื่นหรือ Group Policy ที่ครอบ hostname นี้อยู่แล้ว

## เงื่อนไขก่อนจะมีกฎ

`Check-Network` ใน `portal_control.ps1` เรียก `portal-network` (`portal_network.rs`) แล้วเช็คตามลำดับ ผ่านครบจึงได้ `eligible`

1. Wi-Fi ต่ออยู่จริงที่ interface ที่เลือก และ SSID ตรงกับ profile (ไม่ตรงคือ `not-connected`)
2. MAC ของ Access Point (BSSID) อยู่ในรายการที่ผู้ใช้อนุญาต (`ap-not-approved`)
3. DNS server ใน profile ต้องอยู่ใน DHCP lease ปัจจุบันของ interface นั้น (`dns-not-offered`) อ่านจาก registry ของ Tcpip
4. `dnsRouteVerified` เป็นจริง คือ route ไปหา DNS นั้นออก interface เดียวกับ Wi-Fi และ source IP ตรงกัน (`route-unverified`)

`portal_network.rs` อ่าน SSID กับ BSSID สองรอบ ถ้าเปลี่ยนระหว่างอ่านจะ error ทิ้ง (fail closed เหมือน [M5](m5-walkthrough-th.md)) ส่วนฝั่ง TypeScript `configureArguments()` ตรวจรูปแบบ hostname, IPv4, ไม่เกิน 16 AP และ MAC ซ้ำก่อนเรียก Helper ซึ่งตรวจซ้ำอีกชั้นใน `profile()` เพราะไม่ควรเชื่อ input จากฝั่งที่อยู่ข้างนอก

## ทำไมเป็น Scheduled Task แบบ SYSTEM

Wi-Fi หลุดหรือต่อใหม่ได้ตอนปิดแอปอยู่ กฎต้องถูกถอดหรือสร้างคืนทันที `Register-PortalTask` ลงทะเบียน task ชื่อ `TwinEther Portal DNS` รัน `metric-helper.exe portal-watch` เป็น SYSTEM โดยมี trigger สามแบบ: ตอน boot, ทุก 1 นาที, และเมื่อเกิด event 10000 หรือ 10001 ใน log `Microsoft-Windows-NetworkProfile/Operational` ตั้ง DACL ให้เฉพาะ SYSTEM กับ Administrators แก้ได้ และจำกัดเวลารัน 45 วินาที

ถ้า user ทั่วไปแก้ไฟล์หรือ task ได้ ก็ใช้ SYSTEM ยกระดับสิทธิ์ได้ (นี่คือเหตุผลเชิงออกแบบ ไม่ได้เขียนไว้ในโค้ด) จึงมีด่านเพิ่ม: Helper ต้องรันจากที่ติดตั้งใต้ Program Files (`protected_install`) และ PowerShell ถูกเรียกด้วย path เต็มของ System32 พร้อม `env_clear()` กัน environment ที่ถูกแต่งมา

## โฟลเดอร์ข้อมูลและ DACL

`win::trusted_dir()` ใช้ `%ProgramData%\TwinEther` สร้างโฟลเดอร์ตอนยังไม่มี พร้อม DACL ที่ป้องกันการสืบทอด: Administrators และ SYSTEM ได้ Full, กลุ่ม Users ได้แค่อ่านและรัน ถ้ามีโฟลเดอร์อยู่แล้วต้องเป็นโฟลเดอร์จริง (ไม่ใช่ junction หรือ symlink) และ owner เป็น Administrators หรือ SYSTEM ไม่งั้นปฏิเสธ เพราะอาจมีคนจองชื่อไว้ก่อน (squatting) UI อ่านสถานะจากไฟล์ `portal-status.json` ในนี้ผ่านคำสั่ง `portal-status` โดยไม่ต้องใช้ Admin

## Journal และการพิสูจน์ว่ากฎเป็นของเรา

ก่อนสร้างกฎ `Update-Rule` เขียน journal (`portal-rule-<SHA-256 ของ hostname>.json`) ลงดิสก์ก่อนเสมอ แล้วค่อย `Add-DnsClientNrptRule` โดยใส่ marker ใน Comment (`TwinEther Portal DNS <GUID>`) จากนั้นบันทึก **ID** ของกฎ (`Name`) กับ **fingerprint** (JSON ของ property ทั้งหมดของกฎ) ลง journal แล้วอ่านกลับตรวจกับ `Get-DnsClientNrptPolicy -Effective` อีกที

ก่อนลบหรืออัปเดตทุกครั้ง `Marked-Rule` เทียบ marker, ID, namespace, DNS server, DisplayName และ fingerprint ถ้าไม่ตรงหรือเจอกฎซ้อนจะ throw `RECOVERY_CONFLICT` สถานะเป็น `recovery-conflict` แปลว่ามีคนแก้กฎจากภายนอก (หรือ journal ค้างช่วง `creating` แล้วเจอกฎที่ marker ตรง แต่ยังไม่เคยบันทึก fingerprint) แล้วเราจงใจไม่ลบ ดีกว่าลบกฎของคนอื่นผิดตัว

## ย้ายรายการ hosts พร้อม rollback

ตอนทดลอง user อาจเพิ่มบรรทัด `# TwinEther temporary portal` ไว้ใน hosts ซึ่งบังคับ DNS ไว้เหนือ NRPT การย้ายออก (`Start-HostsMigration`) ทำเฉพาะเมื่อมีบรรทัดนี้บรรทัดเดียวและเป็น entry เดียวของ hostname นั้น และกฎ NRPT ต้อง active กับ resolve ผ่าน Wi-Fi ได้จริงก่อน จากนั้นเขียน journal เก็บ hash ก่อน/หลัง ตำแหน่ง และข้อความเดิม แล้วแทนที่ไฟล์เฉพาะเมื่อ hash ยังตรงกับที่อ่านไว้ (แก้ byte ด้วย Latin-1 ไม่แตะบรรทัดอื่น) ถ้าขั้นไหนพัง `Restore-HostsEntry` ใส่บรรทัดกลับที่เดิม ถ้า user ยังไม่กดยืนยันภายใน 15 นาที (`expiresAt` ใน journal) rollback จะทำเมื่อ Helper ถูกเรียกครั้งถัดไป เช่น รอบของ task ที่รันทุก 1 นาที (ยังไม่ได้ทดสอบเคสนี้แยก)

## ลำดับตอน uninstall

`build/installer.nsh` เรียก `metric-helper.exe portal-uninstall` (หรือ `portal-uninstall-purge` ถ้า user เลือกลบ profile) ลำดับใน `portal_control.ps1` คือ คืน hosts ที่ค้าง, ถอดกฎ NRPT ที่พิสูจน์ ownership ได้, เช็คว่าไม่มี journal ค้าง, ตรวจว่า task ยังเป็นของเราจริง (action และ principal ตรง) แล้ว disable, stop, unregister ท้ายสุด installer ลบรายการ `TwinEtherPortalDns` ใน HKLM Run แล้วอ่านกลับยืนยัน

ถ้า Helper หาย, exit code ไม่ใช่ 0, task ถูกแก้ หรือ journal ค้าง ตัวถอนจะ `Abort` พร้อม exit code 2 และเก็บแอปไว้ เหตุผลคือถ้าลบแอปไปทั้งที่ยังมีกฎ NRPT ค้าง จะเหลือกฎ SYSTEM ที่ไม่มีใครรู้จักและกู้ยาก

## ข้อจำกัดที่ต้องรู้

- SSID และ MAC ของ AP ปลอมได้ จึงเป็นแค่เงื่อนไขจับคู่ ไม่ใช่การยืนยันตัวตนเครือข่าย
- รองรับ IPv4 เท่านั้น (DNS server ต้องเป็น IPv4)
- Secure DNS ของ browser ไม่ถูกแก้ไข และอาจไม่ใช้ DNS policy ของ Windows จึงรับประกันไม่ได้ทุก browser
- กรณีไฟดับกลางการเปลี่ยนกฎ และ subnet ซ้ำ ยังไม่ได้ทดสอบบนเครื่องจริง ตาม design doc

## เช็คด้วยตัวเอง

1. อ่าน `Marked-Rule` แล้วลองไล่ว่าแต่ละเงื่อนไขที่ `throw 'RECOVERY_CONFLICT'` กันกรณีอะไร
2. เปรียบเทียบ `ps1` ที่ใช้ `Get-DnsClientNrptRule` กับ `Get-DnsClientNrptPolicy -Effective` ว่าต่างกันอย่างไร (Local store กับผลที่มีผลจริงรวม Group Policy)
3. การทดสอบจริงที่แตะ NRPT, hosts หรือ task ต้องขอสิทธิ์ทุกรอบ และต้องถามว่าพร้อมกด UAC ไหมก่อนเปิด prompt ตาม `AGENTS.md`
