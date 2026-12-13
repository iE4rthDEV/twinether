# M4 — ตรวจ Gateway และ DNS ต่อ adapter

เปิด TwinEther เลือก adapter แล้วกด **เริ่มติดตาม** (Start monitoring) การ์ด Local Health จะแสดงสองบรรทัดต่อ adapter: Gateway ตอบ ping หรือไม่และใช้เวลาเท่าไร กับ DNS server ของการ์ดนั้นตอบชื่อ `example.com` ได้หรือไม่ ทั้งสองเริ่มและหยุดตาม Monitoring และตรวจเฉพาะการ์ดที่เลือก ไม่ต้องใช้สิทธิ์ Admin ผลตรวจรับจริงอยู่ที่ [ตรวจรับ M3–M5](../acceptance/m3-m5-acceptance-th.md)

## Gateway: ping จาก IP ของการ์ดนั้นเอง

`gateway::probe_interface()` หา adapter จาก GUID ผ่าน Discovery แล้วส่งต่อให้ `target()` คัดกรองก่อน ถ้า adapter ไม่ connected, ไม่มี IPv4 หรือไม่มี Gateway จะได้สถานะอธิบายเหตุผล (`disconnected`, `no_ipv4`, `no_gateway`) โดยไม่ยิงอะไรออกไปเลย Gateway ที่เป็น IPv6 จะได้ `unsupported` เพราะรอบนี้รองรับแค่ IPv4

ตัว ping ใช้ `IcmpSendEcho2Ex` ซึ่งรับ **source address** (IP ต้นทาง) ได้ เราใส่ IPv4 ของการ์ดที่เลือก Windows จึงส่ง Echo ออกทางการ์ดนั้น ไม่ใช่ทางการ์ดที่เป็น Default Route หมดเวลาที่ 750 ms

- Handle จาก `IcmpCreateFile` ห่อด้วย `IcmpHandle` ที่ปิดตัวเองใน `Drop` (แนวคิด **RAII**: ทรัพยากรผูกกับอายุของตัวแปร) แม้ฟังก์ชัน return กลางทางก็ไม่รั่ว
- Buffer คำตอบจองเป็น `Vec<u64>` ไม่ใช่ `Vec<u8>` เพราะ struct `ICMP_ECHO_REPLY` ของ Windows ต้องการ **alignment** (ตำแหน่ง memory ที่หารลงตัว) แบบ 8 byte บน x64
- ถ้า API ล้มเหลวแต่ error code เป็น 0 เราแปลงเป็น 11050 เสมอ จะได้ไม่กลายเป็น "ping ผ่าน 0 ms" ปลอม และถ้าคำตอบมาจาก IP อื่นที่ไม่ใช่ Gateway ก็ไม่นับว่าผ่าน

`outcome()` แยก **timeout** (`no_reply`, UI: ไม่ตอบ ping) ออกจาก **unreachable** (เส้นทางไปไม่ถึง) เพราะ Router หลายรุ่นปิดการตอบ ping ไว้ การไม่ตอบ ping จึงไม่ได้แปลว่าเน็ตล่ม แค่บอกว่าไม่มี Echo กลับมา

## DNS: ถาม DNS server ของการ์ด ไม่ใช่ของ Windows

`dns::probe_interface()` ฝั่ง Agent ไม่เรียก resolver ของระบบ เพราะ Windows จะเลือก DNS ตาม Default Route ทำให้รู้ไม่ได้ว่าการ์ดอื่นใช้ DNS ได้จริงหรือเปล่า เราเลยเลือก IPv4 DNS server ตัวแรกที่ตั้งไว้บนการ์ดนั้น แล้วส่ง query เองผ่าน `network_probe::dns::query()`

- Socket เป็น UDP ที่ bind กับ IP ของการ์ดและตั้ง `IP_UNICAST_IF` (ล็อก interface ขาออก รายละเอียดอยู่ใน [M5](m5-walkthrough-th.md)) และก่อนส่งตรวจซ้ำด้วย route lookup ว่ายังออกทางการ์ดเดิม
- Packet สร้างเองตามรูปแบบ DNS: ID สุ่ม 16 bit, ถาม A record ของ `example.com` คำตอบที่ ID หรือคำถามไม่ตรงจะถูกทิ้งแล้วรอต่อจนครบ 750 ms
- Parser จำกัดทุกอย่างไว้ชัดเจน (ชื่อยาวไม่เกิน 254, record ไม่เกิน 256, ตาม pointer ไม่เกิน 128 ครั้ง) และตาม CNAME ได้ คำตอบแปลกๆ จึงทำให้ได้ `None` ไม่ใช่ panic หรือวนไม่จบ
- สถานะ: `reachable` เมื่อ RCODE เป็น 0 และมี IP กลับมา, `resolution_failed` เมื่อ server ตอบแต่หาชื่อไม่เจอ, `truncated` เมื่อคำตอบถูกตัด (ยังไม่ลองซ้ำด้วย TCP), `no_reply` เมื่อหมดเวลา

parser ชุดนี้อยู่ใน crate `network-probe` ที่ใช้ร่วมกับ M5 ทั้ง Local Health และ Internet Health จึงใช้ resolver ตัวเดียวกัน ไม่มี parser ซ้ำสองชุด

## ฝั่ง Renderer และ Agent

`useLocalHealth()` poll Gateway ทุก 5 วินาที และ DNS ทุก 10 วินาที ไล่ทีละการ์ดและนับรอบใหม่หลังรอบเดิมจบ คำขอจึงไม่ซ้อนกัน ผลผูกกับ session ID ถ้ากด Stop/Start หรือ adapter เปลี่ยน ผลเก่าจะถูกทิ้ง ฝั่ง Agent มี worker thread เดียวที่รับงานจากคิวจำกัด 8 รายการ ping ช้าๆ จึงไม่ทำให้กราฟ Traffic สะดุด

## เช็คด้วยตัวเอง

1. เทียบ Gateway latency กับ `ping -S <IP ของการ์ด> <Gateway>` ใน PowerShell ค่าควรใกล้เคียงกัน (LAN มักต่ำกว่า 1 ms)
2. ถ้ามีสองการ์ด ให้ดูว่าแต่ละการ์ดแสดง Gateway และ DNS server ของตัวเอง ไม่ใช่ค่าซ้ำกัน
3. ลองถอดสายหรือปิด Wi-Fi การ์ดนั้นควรเป็น Offline โดยที่อีกการ์ดยังตรวจต่อได้ ส่วนการบล็อก DNS ด้วย Firewall ต้องใช้ Admin และต้องลบกฎทิ้งทุกครั้งหลังทดสอบ
