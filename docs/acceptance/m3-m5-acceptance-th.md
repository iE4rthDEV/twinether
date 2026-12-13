# ตรวจรับ M3–M5 — 2026-12-05

ขอบเขต: ทดสอบบน Windows notebook, Ethernet และ Wi-Fi hotspot อินเทอร์เน็ตมือถือคนละ ISP; ใช้ packaged app ที่ `dist/win-unpacked/TwinEther.exe` และ Binding CLI จริง ไม่เริ่ม M6

## M3 — Traffic

- ผ่าน: Ethernet เทียบ Task Manager รับ 8.8 Mbps กับ TwinEther 8.93 Mbps; Wi-Fi 8.4 Mbps กับ 8.68 Mbps เป็นการอ่านต่อเนื่องคนละรอบ Sampling ไม่ใช่ค่าที่ timestamp เดียวกัน
- ผ่าน: ผู้ใช้ถอด LAN จริงระหว่าง Monitoring; Wi-Fi ยังรับข้อมูลและกราฟเดินต่อ, Ethernet Offline, แอปไม่ล่ม; เสียบกลับแล้ว traffic/Internet Health ฟื้นตาม Default Route
- พบ P2: ตัวนับ Connected และ Adapter cards ใช้ Discovery snapshot ตอนเปิดหน้า จึงค้างแม้ Traffic/Health รู้ว่าถอดสายแล้ว
- แก้หลังผู้ใช้อนุญาต: Discovery poll ทุก 15 วินาทีหลังคำขอก่อนจบ, คง last-good snapshot เมื่อ background request ล้มเหลว, cleanup ทิ้ง late results; ไม่เพิ่ม refresh generation หรือเปลี่ยน Monitoring/selection/history ระหว่าง automatic poll
- Regression จับ `2 !== 1` ได้ก่อนแก้; หลังแก้ผ่าน 4 เคส รวม unplug/reconnect, ไม่ส่ง request ซ้อน, recovery และ cancellation ข้าม generation
- Packaged physical regression: ถอด LAN แล้ว summary เป็น 1/2 และ Adapter card เป็น Disconnected อัตโนมัติโดยไม่กด Refresh; Wi-Fi/Monitoring ทำงานต่อ
- ผ่าน: เสียบ LAN กลับแล้ว Adapter card กลับ Connected และ summary กลับ 2/2 อัตโนมัติ ครบ `2 → 1 → 2` โดย Monitoring/กราฟยังต่อเนื่อง; สลับหน้าและ Light/Dark ระหว่างติดตามผ่าน
- ผ่าน: Stop ใน packaged ตัวแก้คืนสถานะก่อนเริ่มตรวจ ไม่ค้าง Health ข้าม session; Start รอบใหม่สำเร็จและเปิด Monitoring ไว้ให้ใช้ต่อใน Dark mode
- ใช้งานจริงอย่างน้อยหนึ่งสัปดาห์: ผู้ใช้ยืนยันเมื่อ 2026-12-11 ว่าใช้งานครบแล้ว ปิด M3/Release 1 (ข้อความเดิมก่อนวันนี้ระบุว่า Pending)

## M4 — Local Health

- ผ่าน: Gateway/DNS แยกทั้งสองการ์ดจริงพร้อม traffic; LAN Gateway ต่ำกว่า 1 ms ใกล้เคียง `ping -S`; Wi-Fi ส่วนมาก 3–7 ms ใกล้เคียง ping hotspot (4–5 ms และมี outlier 21 ms)
- ผ่าน: บล็อก UDP/TCP remote port 53 เฉพาะ packaged `network-agent.exe` ด้วย Windows Firewall ชั่วคราวตามที่ผู้ใช้อนุญาต; ทั้งสองการ์ดแสดงไม่ตอบ DNS แต่ Gateway/Link ยังปกติ ไม่แสดง Adapter Disconnected
- ผ่าน: ลบกฎแล้วทั้งสองการ์ดกลับ DNS OK; ไม่เปลี่ยน DNS Router หรือ DNS ของ Windows
- รวมหลักฐานรอบก่อน: parser/timeout/error handling, Start/Stop/session isolation และ UI mock ผ่าน; ไม่ต้อง Admin สำหรับตัวแอปและ probes ส่วนการเพิ่มกฎทดสอบ Firewall ต้องใช้ Admin

## M5 — Binding Gate และ Default Route mode

- หลักฐาน Binding Gate ผ่าน: สอง ISP ได้ Public IP ต่างกัน; ทุก probe ตรวจ Source IPv4/local socket, `IP_UNICAST_IF` readback และ constrained Route Index ตรงกับการ์ดที่เลือก
- ทดสอบ LAN default → Wi-Fi default → LAN default; แต่ละช่วง probe สองการ์ดอย่างละ 3 รอบ รวม 18/18 สำเร็จ; Counter รับ/ส่งเพิ่มบนการ์ดเป้าหมายทุกครั้ง (เป็นหลักฐานประกอบ ไม่ใช่ packet capture)
- แอปย้าย Internet OK ตาม Default Route จริง; อีกเส้นเป็น Not Checked; ตอนถอด LAN Ethernet เป็น Adapter Offline และ Wi-Fi Internet OK โดยไม่สวมผลของอีกการ์ด
- CLI ยังรายงาน `decisionGate: pending` ตาม implementation ที่ตั้งไว้ตายตัว; ผลตรวจรับด้วยหลักฐานบันทึกแยกใน `binding-gate-summary.local.json` ไม่ได้แก้ให้ CLI ประกาศ Gate ผ่านอัตโนมัติ
- คง `std::thread` สำหรับขอบเขตปัจจุบัน: Traffic, local probes และ Internet worker แยกกัน; integration ตรวจ ping/traffic ยังตอบระหว่าง probe และใช้คิวจำกัด ไม่พบเหตุให้เพิ่ม async runtime ในรอบตรวจนี้
- ณ รอบตรวจรับก่อนเริ่มงาน M5 เต็ม แอปยังเป็น Default Route mode; การส่งมอบ per-interface รุ่นใหม่ตรวจรับเสร็จในหัวข้อ M5 completion ด้านล่าง
- หลักฐาน raw เก็บเฉพาะเครื่อง: `binding-dual-isp.local.json`, `binding-wifi-default.local.json`, `binding-lan-restored.local.json`; ไม่ใส่ Public IP ในเอกสารนี้

## การคืนค่าระบบและ checks

- ลบ Firewall rules ทดสอบครบ (เหลือ 0); คืน AutomaticMetric=Enabled ทั้งคู่, Ethernet 25 / Wi-Fi hotspot 45; elevated controller ออกแล้ว
- หลังแก้: Node 17/17, lint, TypeScript, production build และ Windows x64 unpacked package ผ่าน
- Rust Agent 13/13, shared Probe 8/8 และ CLI 5/5 ผ่านก่อนแก้ renderer ใน session เดียวกัน; ไม่มีการเปลี่ยน Rust ในรอบแก้บั๊ก
- ไม่เริ่ม Milestone ถัดไปจนกว่าเงื่อนไขตรวจรับที่ค้างจะครบตามคำสั่งผู้ใช้

## UX follow-up — หลัง commit 344fc91

- ผู้ใช้พบว่าการ์ด Offline ที่เอาติ๊กออกยังอยู่ในตัวหาร และ Download/Upload รวมเป็น `—` เมื่อเลือกสองการ์ดแต่มีการ์ด Offline หนึ่งใบ
- ตัวนับใหม่แสดงจำนวนการ์ด Ethernet/Wi-Fi จริงที่ Connected จาก Windows; ถ้าไม่มีการ์ดที่เลือกไว้แต่ขาดการเชื่อมต่อ แสดงเพียง `1 การ์ด` หรือ `2 การ์ด` โดยไม่แสดงตัวหาร
- แสดง `1/2 การ์ด` เฉพาะมีการ์ดที่เลือกไว้แต่ยังไม่เชื่อมต่อ พร้อมคำอธิบายจำนวนการ์ดที่ขาดการเชื่อมต่อ; การ์ด Virtual/system และ ID ที่ไม่พบใน Discovery ไม่นำมาปน
- Download/Upload รวมเฉพาะ live samples ที่มีตัวเลข finite และไม่ติดลบทั้งสองทิศทาง; หากได้ข้อมูล 1 จาก 2 การ์ด แสดงยอดรวมที่อ่านได้พร้อม caption `รวมการ์ดที่มีข้อมูล 1/2 การ์ด`; ไม่มีข้อมูล live เลยจึงแสดง `—` ส่วน live ที่ rate เป็น 0 แสดง 0 ตามจริง
- Regression ใหม่ 14/14 ผ่านและจับอาการก่อนแก้ได้; ชุด Node ทั้งหมด 31/31, lint/typecheck/build/package ผ่าน
- Packaged UI จริงผ่าน: ทั้งสอง Connected แม้เลือกเฉพาะ LAN แสดง `2 การ์ด`; Wi-Fi Offline+ไม่ติ๊กแสดง `1 การ์ด`; Offline+ติ๊กแสดง `1/2` พร้อมคำอธิบาย
- ติ๊กสองใบแต่ Wi-Fi Offline: summary รับ 2.19 Mbps/ส่ง 0.94 Mbps ตรงกับ LAN card พร้อม caption `1/2`; Wi-Fi card เองยังเป็น Offline และ rate เป็น `—` ไม่ใช่ 0; ผ่านทั้ง Light/Dark
- หลังตรวจ คืน selection ให้เหลือ Ethernet ตามเดิม, Dark mode และเปิด Monitoring กลับแล้ว; ไม่แก้ระบบเครือข่ายในรอบ UX และยังไม่เปิด PR ตามผู้ใช้

## M5 completion — 2026-12-05 รอบ 23:40–23:45 ICT

- ส่งมอบ per-interface DNS และ Verified HTTPS จริงใน production Agent/UI; ใช้ Source Bind/IP_UNICAST_IF ทั้ง DNS UDP และ TCP, ตรวจ constrained Route/Source/Epoch ก่อนรับผล และไม่ fallback แบบ Unbound
- ใช้สอง Internet workers/คิวจำกัด และ Renderer ไม่เกินสองคำขอพร้อมกัน; อัปเดตผลทีละการ์ด, poll +10s หลังแต่ละการ์ดจบ, ไม่ต้องเพิ่ม Tokio
- Packaged baseline เมื่อ LAN เป็น Default Route: Ethernet HTTPS423ms/Wi-Fi HTTPS645ms ต่างเป็น Internet OK และ traffic ต่อเนื่อง
- บล็อก DNS เฉพาะ source ของ Wi-Fi เฉพาะ packaged Agent: Wi-Fi Internet Timeout/DNS ไม่ตอบ แต่ LAN Internet OK HTTPS411ms; Link/Gateway ของ Wi-Fi ยังปกติ
- ขณะ Wi-Fi DNS ถูกบล็อก สลับ Default Route ไป Wi-Fi และยืนยันด้วย Find-NetRoute: LAN ซึ่งไม่ใช่ Default Route ยัง Internet OK HTTPS409ms; Wi-Fi ยังคง Timeout ไม่มีการยืมผล LAN
- ปลดบล็อกและ Stop/Start ใหม่: ทั้งสองกลับ Internet OK (LAN424ms/Wi-Fi645ms) เมื่อ Wi-Fi เป็น Default Route; UI Light/Dark และ session isolation ผ่าน
- คืน Default Route ไป LAN ผ่าน AutomaticMetric เดิม (Ethernet25/Wi-Fi45), กฎ Firewall ทดสอบเหลือ0 และ elevated controller ออก; ตัวแอปใช้งานปกติไม่ต้อง Admin
- Automated: Node36/36, shared Probe12/12, Agent9/9, CLI5/5; DNS tests เดิมย้ายมา shared Probe พร้อม CNAME/bounds/error/cancellation; lint/typecheck/build/package ผ่าน
- Review สองแกน: Standards0 findings / Spec0 findings; ไม่พบ blocker
- ปิด M5 ในขอบเขตที่จำเป็น: ไม่เพิ่ม Custom Endpoint, Speed Test, Public-IP UI, Auto Gate, Failover, Captive Portal, Packet Loss หรือ Event Log; M3 one-week ยังแยกค้างตามจริง และยังไม่เริ่ม M6
- Package ล่าสุด dist/win-unpacked/TwinEther.exe เปิด Dark mode และ Monitoring สองการ์ดไว้ให้ผู้ใช้ตรวจต่อ
