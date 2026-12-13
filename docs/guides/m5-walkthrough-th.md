# M5 — ตรวจ Internet ผ่านแต่ละ interface จริง

เปิด TwinEther เลือก adapter แล้วกด **เริ่มติดตาม** (Start monitoring) การ์ด Internet Health จะตรวจทุกการ์ดที่เลือกและ connected แยกกัน การ์ดละสองขั้น: resolve `api.ipify.org` ผ่าน DNS server ของการ์ดนั้น แล้วเปิด HTTPS ไปที่ endpoint นั้นผ่านการ์ดเดิม ถ้าผ่านจะได้ **Internet OK** พร้อม HTTPS Latency ไม่ต้องใช้สิทธิ์ Admin ผลตรวจรับกับสอง ISP อยู่ที่ [ตรวจรับ M3–M5](../acceptance/m3-m5-acceptance-th.md) หัวข้อ M5 completion

## ปัญหาหลัก: Windows ชอบส่งออกทาง Default Route

ถ้าเปิด socket ธรรมดาแล้ว connect ไป Windows จะเลือกการ์ดที่เป็น **Default Route** (เส้นทางหลักที่ metric ต่ำสุด) เสมอ ต่อให้เราอยากตรวจ Wi-Fi แต่ข้อมูลอาจวิ่งออกทาง LAN แล้วได้ "Internet OK" ที่ไม่จริงกับ Wi-Fi เลย M5 จึงล็อกขาออกสองชั้นใน `network_probe::binding`

1. **Source Bind**: `bind()` socket กับ IPv4 ของการ์ดนั้นก่อน connect
2. **`IP_UNICAST_IF`**: socket option ที่บอก Windows ว่า unicast ขาออกต้องใช้ interface index นี้เท่านั้น ได้ index มาจาก `interface_index()` ซึ่งแปลง GUID → LUID → index ผ่าน Windows API

จุดที่หลอกตาคือ **byte order**: ตอน `setsockopt` ต้องส่ง index แบบ **network byte order** (big-endian, `to_be_bytes()`) แต่ตอน `getsockopt` อ่านกลับ Windows คืนเป็น **host byte order** (little-endian บน x64) ใน `set_interface()` เราอ่านกลับทุกครั้งแล้วเทียบกับ index ที่ขอ ถ้าไม่ตรงถือว่าล้มเหลวทันที index 0 ก็ปฏิเสธเพราะมีความหมายว่า "ให้ Windows เลือกเอง"

หลัง connect แล้ว `connect()` ยังตรวจอีกสองอย่าง คือ local address ของ socket ยังเป็น IP ที่ขอ และ `GetBestRoute2` แบบจำกัด source/index ยังตอบ interface เดิม

## Fail closed: ล้มเหลวคือล้มเหลว

ทุกขั้นที่ตรวจไม่ผ่านจะคืน error ไม่มีการลองซ้ำแบบ **unbound** (ไม่ผูก interface) เพราะการลองซ้ำแบบนั้นจะได้ผลของ Default Route มาสวมแทน ซึ่งแย่กว่าการบอกว่าไม่รู้ DNS ก็เช่นกัน ใช้ DNS server ของการ์ดนั้นผ่าน socket ที่ผูกแล้ว (resolver ตัวเดียวกับ [M4](m4-walkthrough-th.md)) ถ้า DNS ของ Wi-Fi ล่ม Wi-Fi จะเป็น Timeout โดยไม่ยืมคำตอบจาก DNS ของ LAN

## HTTPS ต้องจริง ไม่ใช่แค่ต่อติด

`Client::https_latency()` เปิด TLS ด้วย `native-tls` ซึ่งตรวจ certificate และ hostname ตาม Windows ทั้งหมด จากนั้นส่ง `GET /` แล้วให้ `http::read_public_ip()` อ่านคำตอบ

- ต้องเป็น HTTP 200 ไม่ตาม redirect, header และ body มีขนาดจำกัด (16 KB / 64 byte) รองรับทั้ง Content-Length และ chunked
- Body ต้องเป็น **public IPv4** จริง ถ้าได้ IP private หรือ CGNAT กลับมา แปลว่าอาจเจอ captive portal หรือ proxy จึงไม่นับว่าผ่าน
- Latency นับตั้งแต่ TCP connect จนตรวจ body เสร็จ ไม่รวมเวลา DNS และ**ไม่ใช่** ping RTT ค่าเลยสูงกว่า ping หลายเท่าเป็นเรื่องปกติ
- ทั้งรอบมี deadline 8 วินาทีผ่าน `DeadlineStream` และทุก read/write ผ่าน `Cancellable` ที่เช็คว่ายังเป็น session เดิมอยู่ไหม ถ้ากด Stop กลางทาง probe ก็หยุดทันที

## ผลเก่าต้องทิ้ง

ระหว่าง probe ถ้า route หรือ IP เปลี่ยน ผลที่ได้อาจไม่ใช่ของเส้นทางปัจจุบันแล้ว `routes::Watcher` จึงลงทะเบียน `NotifyRouteChange2` กับ `NotifyUnicastIpAddressChange` ให้ callback เพิ่มค่า **epoch** (ตัวนับรุ่นของ route) ใน atomic ตัวเดียว `internet::probe()` จด epoch และ route ก่อนเริ่ม แล้วเทียบอีกครั้งหลังจบ ถ้า epoch, route, IP หรือ index เปลี่ยน ผลจะเป็น `unknown` เหตุผล `route_changed` และไม่ส่ง latency ถ้า session เปลี่ยนก็ได้ `session_changed` ฝั่ง Renderer ก็ทิ้งคำตอบที่ `routeEpoch` เก่ากว่าค่าปัจจุบันเช่นกัน

## จังหวะและ thread

Agent มี Internet worker สองตัวที่ดึงงานจากคิวจำกัด 4 รายการ การ์ดที่ค้าง timeout จึงไม่แย่งช่องของการ์ดที่ดี `startInternetPolling()` ฝั่ง Renderer ส่งพร้อมกันได้ไม่เกินสองคำขอ และนับ 10 วินาทีใหม่หลังผลของการ์ดนั้นกลับมา ใช้ `std::thread` ธรรมดาพอสำหรับงานขนาดนี้ จึงยังไม่ต้องใช้ async runtime อย่าง Tokio

## เช็คด้วยตัวเอง

1. เปิดสองการ์ดคนละ ISP แล้วดูว่าทั้งสองเป็น Internet OK และ HTTPS Latency ต่างกันตามสายจริง
2. รัน `npm run spike:binding -- --all --repeat 3` แล้วดูว่าแต่ละการ์ดได้ Public IP คนละค่า (อย่าเอา Public IP ไปใส่ในเอกสาร)
3. ถอดสาย LAN ควรได้ LAN เป็น Adapter Offline ส่วน Wi-Fi ยัง Internet OK โดยไม่ยืมผลจาก LAN
4. การสลับ Default Route หรือบล็อก DNS ด้วย Firewall ต้องใช้ Admin และต้องคืน AutomaticMetric และลบกฎทิ้งทุกครั้งหลังทดสอบ
