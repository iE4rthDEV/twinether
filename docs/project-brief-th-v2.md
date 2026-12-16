# TwinEther — Project Brief & Technical Specification

> เอกสารตั้งต้นสำหรับวางแผนและพัฒนา TwinEther (เดิมชื่อ Dual WAN Manager)
>
> **ภาษา:** ไทย  
> **สถานะ:** v2 — ผ่านการ Grilling แล้ว พร้อมเริ่ม Milestone 0  
> **แพลตฟอร์มเป้าหมาย:** Windows 11 x64  
> **ขอบเขต MVP:** Read-only Network Monitoring (ช่วงที่ 1) ต่อด้วย Route Control (ช่วงที่ 2)

---

## 0. สิ่งที่เปลี่ยนจากฉบับก่อน (Dual WAN Manager แนวคิด 2.0)

| เรื่อง                   | ฉบับก่อน                                             | v2                                                                   |
| ------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------- |
| ชื่อโครงการ              | Dual WAN Manager                                     | **TwinEther**                                                        |
| เป้าหมายหลัก             | เรียนรู้และได้แอปมีน้ำหนักเท่ากัน                    | **แอปนำ** เรียนรู้เท่าที่จำเป็นต่อการสร้างแอป                        |
| รูปทรง Roadmap           | Phase ตามเทคโนโลยี (Electron → Rust → … → Dashboard) | **Vertical Slice** แต่ละ Milestone ได้แอปที่ใช้งานได้เพิ่มขึ้น       |
| Release แรกที่ใช้งานได้  | หลัง Phase 7                                         | **Milestone 3** (Adapter + Traffic Mbps แบบ Real-time)               |
| Mini Projects            | Notes App, Mock CLI, Mock System Monitor             | ตัดออก เรียนผ่านโค้ดแอปจริงตามแนวทาง M0                              |
| ความลึกด้าน Network      | ไม่ได้กำหนด                                          | ระดับ "ใช้งานเป็น" + เรียน Routing/Binding เฉพาะจุดใน M5             |
| Build Tool               | Vite (ยังไม่ระบุวิธีต่อกับ Electron)                 | **electron-vite** ตั้งแต่วันแรก                                      |
| UI Components            | ไม่มี                                                | **shadcn/ui** (Tailwind + Radix)                                     |
| Icons                    | ไม่ได้กำหนด                                          | **Lucide**                                                           |
| Rust Concurrency         | ยังไม่ตัดสินใจ                                       | `std::thread` + channel ทบทวนอีกครั้งที่ M5                          |
| แนวคิดแบบ Speedify       | ไม่มี                                                | เพิ่ม **ช่วงที่ 2: Route Control** ต่อจาก MVP; Bonding อยู่นอก Scope |
| ประเด็นเปิดใน Section 22 | เปิดทั้งหมด                                          | ล็อกแล้วส่วนใหญ่ ส่วนที่เหลือผูกกับ Milestone                        |

---

## 1. ภาพรวมโครงการ

**TwinEther** คือเครื่องมือส่วนตัวที่สร้างขึ้นเพื่อแก้ปัญหาของตัวเองในการใช้ Internet สองระบบคู่กัน (Wi-Fi และ Ethernet) เริ่มจากการมองเห็นสุขภาพของแต่ละเส้นอย่างแม่นยำ แล้วต่อยอดสู่การควบคุมเส้นทางแบบ Speedify ในขอบเขตที่ทำได้จริงโดยไม่ต้องพึ่ง Server ภายนอก

แอปเป็น Desktop Application บน Windows 11 แสดงผลผ่าน Dashboard แบบ Real-time

**ที่มาของชื่อ:** "Ether" เดิมหมายถึงตัวกลางที่เชื่อกันว่าคลื่นวิทยุเดินทางผ่าน (อากาศ หรือ Wireless) และเป็นที่มาของชื่อ Ethernet (สาย) TwinEther จึงหมายถึงสองเส้นทางคู่กัน ทั้ง Wi-Fi และ Ethernet และเล่นคำกับ iEarth (Earth → Ether)

- **ช่วงที่ 1 — Monitor (MVP, M0–M7):** Read-only ไม่แก้ค่าเครือข่ายใดๆ
- **ช่วงที่ 2 — Control (M8–M11):** สลับเส้นเอง, Auto Failover และแบ่งเส้นตามแอป

### 1.1 ปัญหาและบริบทการใช้งาน

เครื่องที่ใช้งานเชื่อมต่อเครือข่ายมากกว่าหนึ่งช่องทาง เช่น

- Wi-Fi หอพัก ซึ่งอาจต้องผ่าน Captive Portal เพื่อเข้าสู่อินเทอร์เน็ต
- Router TP-Link Archer MR505 ที่เชื่อมต่อผ่าน Ethernet และทำหน้าที่เป็นช่องทางสำรอง

ต้องการดูข้อมูลของแต่ละ Interface แยกจากกัน และติดตามได้พร้อมกันว่า Adapter ยังเชื่อมต่ออยู่หรือไม่, ติดต่อ Gateway ได้หรือไม่, DNS ทำงานหรือไม่, ออกอินเทอร์เน็ตได้หรือไม่ และมี Traffic รับส่งเท่าใด จากนั้นจึงอยากควบคุมได้ว่า Traffic จะออกทางเส้นไหน

> ข้อควรเข้าใจ: การเลือก Interface เพื่อ Monitor **ไม่ได้หมายความว่า Traffic ของโปรแกรมอื่นจะถูกส่งผ่าน Interface นั้น** การตรวจสอบ Health ของแต่ละเส้นทางต้องออกแบบให้ผูกกับ Interface/Source Address ที่ต้องการ และต้องทดสอบพฤติกรรม Routing ของ Windows จริง

### 1.2 เป้าหมายของโครงการ

เรียงตามลำดับความสำคัญ:

1. **ได้เครื่องมือที่ใช้งานได้จริงทุกวัน** และได้เร็ว (Release แรกที่ M3)
2. **เรียนรู้เท่าที่จำเป็นต่อการสร้างแอป** ทั้ง Electron, Rust และ Network โดยเรียนจากงานจริงในแต่ละ Milestone ไม่เรียนเกินกว่าที่ใช้
3. สร้าง Portfolio Project ที่แสดงความเข้าใจ Desktop Architecture, Process Management และ Windows Network Programming

### 1.3 เทียบกับ Speedify: ทำอะไรได้ ทำอะไรไม่ได้

Speedify มี 3 โหมดหลัก TwinEther เลือกทำเฉพาะส่วนที่ไม่ต้องพึ่ง Server ภายนอก

| ความสามารถ                                 | Speedify                   | TwinEther                                    | เหตุผล                                                                                                      |
| ------------------------------------------ | -------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Monitor สุขภาพแต่ละเส้น                    | มี                         | **ช่วงที่ 1**                                | ฐานของทุกอย่าง ต้องวัดให้ถูกก่อนจะควบคุม                                                                    |
| สลับเส้นเอง                                | มี                         | **M8**                                       | ปรับ Interface Metric ต้องใช้สิทธิ์ Admin                                                                   |
| Auto Failover                              | มี (เฉพาะ Connection ใหม่) | **M9** (เส้นเดิมเสียต้องให้แอปเชื่อมต่อใหม่) | ไม่มี Tunnel จึงย้าย Connection เดิมข้ามเส้นไม่ได้                                                          |
| แบ่งเส้นตามแอป/Connection                  | บางส่วน                    | **M11** ผ่าน Local Proxy                     | ใช้ความรู้ Interface Binding จาก M5                                                                         |
| **Bonding** (ไฟล์เดียววิ่งสองเส้นพร้อมกัน) | มี                         | **ไม่ทำ**                                    | ต้องมี Server ปลายทางประกอบ Packet กลับ (Tunnel + Relay) เป็นงานระดับ Systems ที่อยู่นอกเป้าหมายการเรียนรู้ |
| Redundant Mode (ส่ง Packet ซ้ำสองเส้น)     | มี                         | **ไม่ทำ**                                    | ต้องมี Server ปลายทางเช่นกัน                                                                                |

---

## 2. ข้อสรุปและการตัดสินใจที่ยืนยันแล้ว

รายการในส่วนนี้ถือเป็น **ข้อกำหนดที่ตัดสินใจแล้ว** เว้นแต่เจ้าของโครงการจะเปลี่ยนแปลงภายหลัง

| หัวข้อ                      | การตัดสินใจ                                                              |
| --------------------------- | ------------------------------------------------------------------------ |
| ชื่อโครงการ                 | TwinEther                                                                |
| เป้าหมายหลัก                | แอปนำ เรียนรู้เท่าที่จำเป็น                                              |
| ประเภทแอป                   | Windows Desktop Application                                              |
| Platform                    | Windows 11 **x64** เท่านั้น (ยังไม่รองรับ ARM64)                         |
| Desktop Framework           | Electron                                                                 |
| Build Tool                  | **electron-vite** ตั้งแต่โปรเจกต์จริงวันแรก                              |
| Frontend                    | React + TypeScript                                                       |
| UI Components               | **shadcn/ui** ตัวเดียว (ไม่ใช้ daisyUI ควบคู่)                           |
| Icons                       | **Lucide**                                                               |
| Backend                     | Rust                                                                     |
| Rust Concurrency            | `std::thread` + channel ทบทวนอีกครั้งที่ M5                              |
| การสื่อสาร Electron–Rust    | Child Process ผ่าน stdin/stdout                                          |
| รูปแบบข้อความ               | JSON Lines (JSONL)                                                       |
| การเชื่อม Frontend–Electron | Preload + Context Bridge + Electron IPC                                  |
| Rust Agent Startup          | เปิดทันทีตอน App Start (ไม่ใช้ Lazy)                                     |
| Restart Policy              | ผู้ใช้กดปุ่ม Restart เอง (ไม่มี Auto Restart ใน MVP)                     |
| รูปทรง Roadmap              | Vertical Slice — แต่ละ Milestone ได้แอปที่ใช้งานได้เพิ่มขึ้น             |
| ความลึกด้าน Network         | ระดับใช้งานเป็น + Routing/Binding เฉพาะจุดใน M5                          |
| ขอบเขต MVP (ช่วงที่ 1)      | Read-only Network Monitoring                                             |
| ช่วงที่ 2                   | Route Control (M8–M11) หลัง MVP เสร็จ                                    |
| Bonding / Redundant         | ไม่ทำ (ต้องมี Server ปลายทาง)                                            |
| การเลือก Interface          | ผู้ใช้เลือกเอง เลือกได้หลาย Interface และ **จำการเลือกไว้ในไฟล์ Config** |
| ประวัติ Monitoring          | เก็บเฉพาะ Session ในหน่วยความจำ                                          |
| Retention ในหน่วยความจำ     | Event Log 500 รายการ, Chart 5 นาทีล่าสุดต่อ Interface                    |
| Database                    | ไม่มี (ไฟล์ Config สำหรับ Preference ไม่นับเป็น Database)                |
| Cloud Backend               | ไม่มี                                                                    |
| Routing / Network Priority  | ไม่แก้ไขในช่วงที่ 1                                                      |
| สิทธิ์ Administrator        | ช่วงที่ 1 ไม่ใช้; ช่วงที่ 2 จำเป็นสำหรับ M8–M9 (ออกแบบแยกใน M8)          |

### 2.1 Technology Stack

ตรวจสอบเวอร์ชันที่เข้ากันได้ทั้งชุดตอนเริ่ม M1 แล้ว Pin Version ไว้

| Layer                 | Technology                                            | หมายเหตุ                                                    |
| --------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| Desktop               | Electron                                              |                                                             |
| Build / Dev Server    | electron-vite                                         | Build main, preload, renderer แยกกันด้วย Config เดียว       |
| UI                    | React + TypeScript                                    |                                                             |
| Styling               | Tailwind CSS                                          | shadcn/ui ต้องใช้                                           |
| UI Components         | shadcn/ui (บน Radix)                                  | Component ถูก Copy เข้า Repo อ่านและแก้เองได้               |
| Icons                 | Lucide (`lucide-react`)                               | เป็น Icon Set มาตรฐานของ shadcn/ui อยู่แล้ว                 |
| State Management      | Zustand                                               |                                                             |
| Charts                | Recharts                                              | shadcn/ui Chart Component สร้างบน Recharts จึงใช้ร่วมกันได้ |
| Electron–Rust         | Node.js `child_process.spawn()` + stdio               |                                                             |
| Message Serialization | Serde / serde_json ฝั่ง Rust และ JSON ฝั่ง TypeScript |                                                             |
| Windows API           | `windows-rs`                                          |                                                             |
| Frontend Testing      | Vitest                                                |                                                             |
| Rust Testing          | Rust unit/integration tests                           |                                                             |
| Windows Packaging     | electron-builder                                      | Template ของ electron-vite รวมไว้แล้ว                       |

ไม่ควรเพิ่ม Library เพียงเพราะเป็นที่นิยม ต้องมีเหตุผลจาก Requirement หรือช่วยลดความซับซ้อนที่วัดได้

### 2.2 เหตุผลที่เลือก electron-vite

- Electron มี 3 ส่วนที่ต้อง Build แยกกัน (main, preload, renderer) electron-vite จัดการทั้งสามด้วย Config เดียว
- มี HMR ฝั่ง Renderer และ Hot Reload ฝั่ง main/preload ทำให้วงจรพัฒนาเร็ว ตรงกับเป้าหมาย "ได้แอปเร็ว"
- Template มี React + TypeScript + electron-builder ครบ ตรงกับ Stack
- ทางเลือกที่ไม่เลือก:
  - **ต่อ Vite + Electron เองในโปรเจกต์จริง:** ได้ความเข้าใจ แต่เสียเวลาดูแล Config ที่ไม่ใช่เป้าหมายของแอป อธิบาย Config ที่เกี่ยวข้องผ่านโปรเจกต์จริงตามแนวทาง M0
  - **Electron Forge + Vite Plugin:** เป็น Toolchain ทางการ แต่ Vite Plugin ยังมีสถานะ Experimental (ตรวจสอบอีกครั้งตอนเริ่ม M1)

### 2.3 เหตุผลที่เลือก shadcn/ui ตัวเดียว

- เข้ากับ React + TypeScript โดยตรง และได้ Accessibility จาก Radix (Dialog, Dropdown, Tooltip)
- Component อยู่ใน Repo ของเรา จึงอ่าน เรียนรู้ และปรับแต่งได้
- ใช้ Lucide เป็นค่าเริ่มต้น
- ไม่ใช้ daisyUI ร่วมด้วย เพราะทำหน้าที่ซ้อนกัน (Class-based Theme บน Tailwind) และจะทำให้มี Design Language สองแบบในแอปเดียว

---

## 3. ขอบเขต

### 3.1 สิ่งที่ต้องทำใน MVP (ช่วงที่ 1)

- ค้นหา Network Adapter ที่มีอยู่ในเครื่อง
- แสดงชื่อ, คำอธิบาย, ประเภท และสถานะของ Adapter
- อ่าน IPv4, Gateway และ DNS เบื้องต้น
- ให้ผู้ใช้เลือก Interface ที่ต้องการ Monitor ได้มากกว่าหนึ่งรายการ และจำการเลือกไว้
- ตรวจสอบสถานะ Adapter
- ตรวจสอบ Gateway Reachability
- ตรวจสอบ DNS Resolution
- ตรวจสอบ Internet Connectivity (แยกตาม Interface หาก Binding พิสูจน์ได้ใน M5 มิฉะนั้นเฉพาะ Default Route)
- ตรวจสอบ Captive Portal ในระดับเบื้องต้น โดยต้องไม่สรุปผิดจากหลักฐานที่ไม่เพียงพอ
- วัด Latency
- คำนวณ Packet Loss จากหลาย Probe
- อ่าน Traffic Counters และคำนวณ Download/Upload Mbps
- แสดงข้อมูลบน Dashboard แบบ Real-time
- แสดง Event Log เฉพาะ Session
- หยุด Monitoring และปิด Rust Process อย่างถูกต้องเมื่อปิดแอป

### 3.2 เลื่อนไปช่วงที่ 2 (Route Control)

- Manual Route Switching / เปลี่ยน Interface Metric (M8)
- Auto Failover (M9)
- แบ่งเส้นทางตามแอปหรือ Connection ผ่าน Local Proxy (M11)

ห้ามดึงเข้ามาใน MVP เพราะต้องใช้สิทธิ์ Admin และต้องมี Safety Design ที่ยังไม่ได้ออกแบบ

### 3.3 สิ่งที่ไม่ทำ (ทั้งสองช่วง เว้นแต่ทบทวนใหม่)

- Bonding และ Redundant Mode แบบ Speedify (ต้องมี Server ปลายทาง)
- แก้ไข IP / DNS / Gateway Configuration
- จัดการ Wi-Fi Password
- Speed Test ที่วัด Bandwidth ของ Internet แบบเต็มรูปแบบ
- บันทึกประวัติข้าม Session / SQLite หรือ Database อื่น
- Cloud Sync / Cloud Backend
- Windows Notification, System Tray / Background Service, Startup on Boot (ดู Section 21)

ฟีเจอร์ใน Section 21 อาจพิจารณาภายหลัง แต่ห้ามขยายเข้ามาโดยไม่ทบทวน Scope, Permission และ Safety Requirements ก่อน

---

## 4. ผู้ใช้และสถานการณ์ใช้งานหลัก

### Scenario A: ใช้ Wi-Fi เพียง Interface เดียว

1. เปิดแอป
2. แอปค้นหา Network Adapter
3. ผู้ใช้เลือก Wi-Fi
4. Dashboard แสดง IP, Gateway, DNS และสถานะการเชื่อมต่อ
5. ผู้ใช้เริ่ม Monitoring
6. แอปแสดง Health, Latency, Packet Loss และ Traffic

### Scenario B: ใช้ Ethernet เพียง Interface เดียว

ขั้นตอนเหมือน Scenario A แต่เลือก Ethernet แทน และต้องไม่สมมติว่า Adapter ทุกตัวเป็น Wi-Fi

### Scenario C: เชื่อมต่อ Wi-Fi และ Ethernet พร้อมกัน

1. แอปค้นหา Adapter ทั้งสองรายการ
2. ผู้ใช้เลือกทั้ง Wi-Fi และ Ethernet
3. Monitoring Engine ตรวจแต่ละ Interface แยกกัน
4. Dashboard ต้องแสดงผลแยกตาม Interface
5. การตรวจสอบ Health ของ Interface หนึ่งต้องไม่เผลอใช้ Default Route ของอีก Interface โดยไม่รู้ตัว

### Scenario D: Wi-Fi เชื่อมต่อ Gateway ได้ แต่ Captive Portal หมดอายุ

- Adapter อาจยัง Connected
- Gateway อาจ Reachable
- DNS อาจทำงานหรือไม่ทำงาน ขึ้นกับเครือข่าย
- Internet Check อาจถูก Redirect ไปหน้า Login
- ระบบต้องไม่สรุปว่า Adapter เสียเพียงเพราะเข้า Internet ไม่ได้
- แยกสถานะ `login_required` เมื่อมีหลักฐานสนับสนุน เช่น HTTP Redirect หรือ Captive Portal Detection ที่เหมาะสม

### Scenario E: Interface หลุดระหว่าง Monitoring

- ตรวจจับการ Disconnect หรือ Adapter หายไป
- แสดงสถานะของ Interface นั้นว่า Disconnected/Unknown ตามหลักฐาน
- ไม่ทำให้ Monitoring ของ Interface อื่นหยุดหรือแอป Crash
- เมื่อเชื่อมต่อกลับมา ต้องสามารถอัปเดตข้อมูลและกลับมา Monitor ได้ตามการออกแบบ

---

## 5. Functional Requirements

| ID    | Feature                      | Requirement                                                                                                                                                                          | Priority |
| ----- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| FR-01 | Interface Discovery          | ค้นหา Network Adapter ทั้งหมดที่ระบบมองเห็น                                                                                                                                          | Must     |
| FR-02 | Interface Classification     | แยกประเภท Wi-Fi / Ethernet / Other                                                                                                                                                   | Must     |
| FR-03 | Interface Selection          | ผู้ใช้เลือก Adapter เพื่อ Monitor ได้หลายรายการ                                                                                                                                      | Must     |
| FR-04 | Network Details              | แสดง IPv4, Gateway และ DNS                                                                                                                                                           | Must     |
| FR-05 | Adapter Status               | แสดง Connected / Disconnected / Disabled / Unknown                                                                                                                                   | Must     |
| FR-06 | Gateway Health               | ตรวจ Gateway Reachability                                                                                                                                                            | Must     |
| FR-07 | DNS Health                   | ตรวจ DNS Resolution                                                                                                                                                                  | Must     |
| FR-08 | Internet Health              | ตรวจ HTTPS/Internet Connectivity                                                                                                                                                     | Must     |
| FR-09 | Captive Portal Detection     | ตรวจจับหรือแจ้งสถานะ Login Required เมื่อมีหลักฐาน                                                                                                                                   | Should   |
| FR-10 | Interface-aware Health Check | Health Check ต้องผูกกับ Interface/Source ที่กำลังตรวจ หาก Spike ใน M5 พิสูจน์ว่าทำไม่ได้ ให้ใช้ Fallback: ตรวจ Internet เฉพาะ Default Route และแสดง `not_checked` ให้ Interface อื่น | Must     |
| FR-11 | Latency                      | วัด Latency ของ Probe ที่กำหนด                                                                                                                                                       | Must     |
| FR-12 | Packet Loss                  | คำนวณจาก Probe หลายครั้ง                                                                                                                                                             | Must     |
| FR-13 | Traffic Monitor              | อ่าน Received/Sent Bytes ของแต่ละ Interface                                                                                                                                          | Must     |
| FR-14 | Traffic Rate                 | คำนวณ Download/Upload Mbps                                                                                                                                                           | Must     |
| FR-15 | Real-time Dashboard          | แสดงผล Monitoring ของหลาย Interface                                                                                                                                                  | Must     |
| FR-16 | Session Event Log            | แสดงเหตุการณ์ภายใน Session                                                                                                                                                           | Should   |
| FR-17 | Monitoring Lifecycle         | เริ่ม/หยุด Monitoring ได้ และไม่มี Task ค้างเมื่อปิดแอป                                                                                                                              | Must     |
| FR-18 | Selection Persistence        | จำ Interface ที่เลือกไว้ในไฟล์ Config และโหลดกลับเมื่อเปิดแอป                                                                                                                        | Must     |
| FR-19 | Backend Restart              | เมื่อ Rust Agent Crash ให้ UI แจ้งและมีปุ่ม Restart                                                                                                                                  | Must     |

---

## 6. Non-Functional Requirements

| ID     | ด้าน            | ข้อกำหนด                                                                                            |
| ------ | --------------- | --------------------------------------------------------------------------------------------------- |
| NFR-01 | Performance     | ใช้ CPU/RAM ต่ำและไม่ Poll งานที่ไม่จำเป็นถี่เกินไป                                                 |
| NFR-02 | Responsiveness  | งานตรวจ Network ต้องไม่ทำให้ UI ค้าง                                                                |
| NFR-03 | Reliability     | Adapter หาย, Network หลุด หรือ Rust Process Crash ต้องไม่ทำให้แอปเสียหายทั้งหมด                     |
| NFR-04 | Security        | Renderer ไม่มีสิทธิ์เข้าถึง Node.js โดยตรง และ Backend เป็น Read-only                               |
| NFR-05 | Maintainability | แยก Frontend, Electron Main, Process Manager, Rust Protocol และ Network Logic                       |
| NFR-06 | Compatibility   | รองรับ Windows 11                                                                                   |
| NFR-07 | Offline         | ไม่ต้องพึ่ง Cloud Backend                                                                           |
| NFR-08 | Lifecycle       | ปิดแอปแล้วต้องหยุด Monitoring และ Rust Process                                                      |
| NFR-09 | Data Scope      | เก็บ Monitoring History เฉพาะ Session                                                               |
| NFR-10 | Permission      | ช่วงที่ 1 ไม่ใช้ Administrator; ช่วงที่ 2 ใช้เฉพาะคำสั่งที่จำเป็นผ่าน Elevated Helper (ออกแบบใน M8) |

---

## 7. System Architecture

### 7.1 ภาพรวมการทำงาน

```text
┌──────────────────────────────────────────────┐
│               Renderer Process               │
│            React + TypeScript UI              │
│  Dashboard / Interface Selection / Events     │
└──────────────────────┬───────────────────────┘
                       │ window API
┌──────────────────────▼───────────────────────┐
│                Preload Script                 │
│       Context Bridge / Allowlisted API        │
└──────────────────────┬───────────────────────┘
                       │ Electron IPC
┌──────────────────────▼───────────────────────┐
│                Electron Main                  │
│ IPC Handlers / App Lifecycle / Window         │
│              Rust Process Manager             │
└──────────────────────┬───────────────────────┘
                       │ child_process.spawn()
                 stdin / stdout / stderr
┌──────────────────────▼───────────────────────┐
│                 Rust Agent                   │
│ JSONL Protocol / Command Handler              │
│ Discovery / Monitoring / Health Checker      │
└──────────────────────┬───────────────────────┘
                       │
┌──────────────────────▼───────────────────────┐
│              Windows Network APIs             │
│ GetAdaptersAddresses / GetIfTable2 / Sockets  │
└──────────────────────────────────────────────┘
```

### 7.2 หน้าที่ของแต่ละส่วน

| Component            | Responsibility                                             |
| -------------------- | ---------------------------------------------------------- |
| React Renderer       | แสดง Dashboard, รับ User Interaction และจัดการ UI State    |
| Preload              | เปิดเผย API แบบจำกัดขอบเขตให้ Renderer ผ่าน Context Bridge |
| Electron Main        | จัดการ App Lifecycle, IPC และ Rust Process                 |
| Rust Process Manager | เปิด, สื่อสาร, ตรวจสอบ และปิด Rust Executable              |
| JSONL Protocol       | กำหนดรูปแบบ Command, Response และ Event ระหว่างสอง Process |
| Rust Command Handler | ตรวจสอบและกระจายคำสั่งไปยัง Module ที่เกี่ยวข้อง           |
| Network Discovery    | ค้นหา Adapter และข้อมูล Address                            |
| Monitoring Engine    | จัดการ Sampling และ Monitoring หลาย Interface              |
| Health Checker       | ตรวจ Gateway, DNS และ Internet แยกกัน                      |
| Statistics Collector | อ่าน Counter และคำนวณ Traffic Rate                         |
| Windows API Layer    | ติดต่อ Windows Networking APIs                             |

### 7.3 เหตุผลที่เลือก Child Process + stdio

เลือกใช้ Node.js `child_process.spawn()` เพื่อเปิด Rust Executable เป็น Process แยกจาก Electron Main Process

เหตุผล:

- แยก Rust ออกจาก Electron ได้ชัดเจน
- ทดสอบ Rust Executable แยกจาก Electron ได้
- Rust Crash ไม่จำเป็นต้องทำให้ Electron Main Process Crash ตาม
- ไม่ต้องเปิด Local HTTP Server หรือจัดการ Port
- รองรับ Command/Response และ Event Streaming ผ่าน stdio
- เหมาะกับ Backend Monitoring ที่ทำงานต่อเนื่องตลอด Session

**ไม่ได้เลือก Native Node.js Addon (N-API) ใน MVP** เพราะต้องจัดการ Native Binding, Build และ Runtime Integration เพิ่มเติม และไม่จำเป็นสำหรับ Use Case ปัจจุบัน

**ไม่ได้เลือก Local HTTP/WebSocket Server ใน MVP** เพราะจะเพิ่มการดูแล Port, Server Lifecycle และ Local API Security โดยที่แอปยังไม่มีความต้องการให้ Client อื่นเชื่อมต่อ

---

## 8. Electron Architecture และ Security

### 8.1 Process Responsibilities

**Renderer Process**

- ใช้ React + TypeScript
- แสดงข้อมูลและรับ Input จากผู้ใช้
- เรียกเฉพาะ API ที่ Preload เปิดเผย
- ไม่เข้าถึง `Node.js`, `child_process` หรือ File System โดยตรง

**Preload Script**

- ใช้ `contextBridge` เปิดเผย API แบบ Allowlist
- ไม่เปิดเผย `ipcRenderer` ทั้ง Object ให้ Renderer
- Validate รูปแบบข้อมูลฝั่งที่เหมาะสมก่อนส่ง IPC
- จัด API สำหรับ Subscribe/Unsubscribe Event

**Electron Main Process**

- ลงทะเบียน IPC Handler
- จัดการ Window และ App Lifecycle
- เป็นเจ้าของ Rust Process Manager
- ตรวจสอบ Input จาก Renderer ก่อนส่งต่อไป Rust
- รับ Rust Response/Event และส่งต่อไป Renderer

### 8.2 Security Requirements

- เปิด `contextIsolation`
- ปิด `nodeIntegration` สำหรับ Renderer
- ใช้ Sandbox ตามแนวทาง Electron ที่เหมาะสม
- ไม่ expose API กว้างเกินจำเป็น
- ใช้ IPC Channel ที่กำหนดชื่อและหน้าที่ชัดเจน
- Validate Input ทุก Command
- ใช้ `spawn()` โดยไม่เปิด `shell` และไม่ต่อ Command String จาก User Input
- ตรวจสอบ Window/Frame ต้นทางของ IPC ตามความเหมาะสม
- ไม่เปิด Local Server ใน MVP
- ไม่เก็บ Wi-Fi Password
- ช่วงที่ 1: ไม่แก้ Network Configuration และไม่ขอสิทธิ์ Administrator
- ช่วงที่ 2: Security Requirements ของ Elevated Helper, Rollback และ Local Proxy อยู่ใน M8–M11 (Section 17) และ Section 20

---

## 9. Electron–Rust Communication Specification

### 9.1 Transport

ใช้ `child_process.spawn()` เปิด Rust Executable และเชื่อม Stream ดังนี้

| Stream | Direction       | หน้าที่                                    |
| ------ | --------------- | ------------------------------------------ |
| stdin  | Electron → Rust | ส่ง Command เป็น JSONL                     |
| stdout | Rust → Electron | ส่ง Response และ Event เป็น JSONL เท่านั้น |
| stderr | Rust → Electron | ส่ง Log และ Diagnostic Message             |

**ข้อบังคับ:** ห้ามเขียน Log, `println!` Debug หรือข้อความอื่นที่ไม่ใช่ Protocol ลง stdout เพราะจะทำให้ Electron Parse Message ผิดพลาด

### 9.2 JSONL Framing

- Encoding: UTF-8
- หนึ่ง JSON Message ต่อหนึ่งบรรทัด
- ปิดท้าย Message ด้วย `\n`
- Rust อ่าน stdin แบบ Line-oriented
- Electron ต้องสะสม stdout chunks แล้วแยก Message ตาม newline
- ห้ามสมมติว่า 1 Stream Chunk เท่ากับ 1 JSON Message
- ต้องรองรับกรณี Chunk หนึ่งมีหลาย Message หรือ Message เดียวถูกแบ่งหลาย Chunk
- กำหนดขนาด Message สูงสุด เช่น 1 MB เป็นค่าเริ่มต้นสำหรับ MVP และปรับได้เมื่อมีเหตุผล

### 9.3 Message Types

มี 3 ประเภทหลัก:

1. `command` — คำสั่งจาก Electron ไป Rust
2. `response` — ผลตอบกลับของ Command โดยจับคู่ด้วย Request ID
3. `event` — เหตุการณ์หรือข้อมูล Monitoring จาก Rust ที่ส่งได้โดยไม่ต้องรอ Request

### 9.4 Command Schema (TypeScript Concept)

```ts
type AgentCommand =
  | {
      type: 'command'
      id: string
      command: 'get_network_interfaces'
    }
  | {
      type: 'command'
      id: string
      command: 'get_interface_details'
      payload: { interfaceId: string }
    }
  | {
      type: 'command'
      id: string
      command: 'start_monitoring'
      payload: { sessionId: string; interfaceIds: string[] }
    }
  | {
      type: 'command'
      id: string
      command: 'stop_monitoring'
    }
  | {
      type: 'command'
      id: string
      command: 'shutdown'
    }
  | {
      type: 'command'
      id: string
      command: 'ping' // ใช้ทดสอบ Protocol ใน M1
    }
```

### 9.5 Response Schema

```ts
type AgentResponse<T> = {
  type: 'response'
  id: string
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
  }
}
```

ตัวอย่าง:

```json
{"type":"response","id":"req-001","success":true,"data":[]}
{"type":"response","id":"req-002","success":false,"error":{"code":"INVALID_INTERFACE","message":"Interface not found"}}
```

### 9.6 Event Schema

```ts
type AgentEvent<T> = {
  type: 'event'
  event: string
  data: T
  timestamp: string
}
```

ตัวอย่าง:

```json
{"type":"event","event":"ready","data":{"version":"0.1.0"},"timestamp":"2026-12-02T01:00:00Z"}
{"type":"event","event":"monitoring_update","data":{"sessionId":"a0000000-0000-4000-8000-000000000003","elapsedMs":1000,"samples":[{"interfaceId":"a0000000-0000-4000-8000-000000000001","downloadMbps":25.6,"uploadMbps":8.2,"state":"live"}]},"timestamp":"2026-12-02T01:00:01Z"}
```

### 9.7 Protocol Rules

- ทุก Command ต้องมี Request ID ที่ไม่ซ้ำกับ Request ที่ยัง Pending
- Response ต้องสะท้อน Request ID เดิม
- Event ไม่ต้องมี Request ID แต่ต้องมี Event Name, Data และ Timestamp
- Rust ต้องส่ง `ready` Event เมื่อ Initialization เสร็จและพร้อมรับ Command
- Electron ต้องไม่ส่ง Command ที่ต้องใช้ Backend ก่อน Ready
- Request ที่ Timeout ต้องถูกนำออกจาก Pending Request Map
- หาก Rust Exit/Error ต้อง Reject Pending Requests ทั้งหมด
- JSON ที่ไม่ถูกต้องต้องถูกจัดการอย่างปลอดภัย ไม่ทำให้ Process Crash โดยไม่มีเหตุผล
- กำหนด Backpressure และ Queue Policy ในกรณี Rust ส่ง Event เร็วกว่าที่ Electron ประมวลผลได้
- ต้องมีการจัดการ stdin `write()` Backpressure ฝั่ง Electron
- แยก Application Error, Protocol Error และ Process Error

### 9.8 Process Lifecycle

| เหตุการณ์                    | พฤติกรรมที่คาดหวัง                           |
| ---------------------------- | -------------------------------------------- |
| Electron เริ่มทำงาน          | เริ่ม Rust Process ตาม Lifecycle ที่กำหนด    |
| Rust Spawn สำเร็จ            | รอ `ready` Event                             |
| Rust Ready                   | เปิดให้เรียก Network Commands                |
| Rust Error/Exit              | Mark Backend Unavailable และแจ้ง UI          |
| Request ค้างตอน Process Exit | Reject Pending Requests                      |
| User สั่ง Restart            | ปิด Process เดิมและเปิดใหม่อย่างปลอดภัย      |
| App กำลังปิด                 | หยุด Monitoring และส่ง `shutdown`            |
| Rust ไม่ปิดตามเวลา           | ใช้ Timeout และ Force Termination ตามขั้นตอน |
| App ปิดเสร็จ                 | ต้องไม่มี Rust Process ของแอปค้างอยู่        |

ล็อกแล้วใน v2:

- เปิด Rust Agent ตอน App Start (ไม่ใช้ Lazy)
- Restart ให้ผู้ใช้กดเอง ไม่มี Auto Restart ใน MVP
- Packaged App วาง Agent ไว้ใน `extraResources` ของ electron-builder

ยังต้องกำหนดใน M1:

- Timeout สำหรับ `ready` และแต่ละ Command
- เวลารอ Graceful Shutdown ก่อน Force Kill
- วิธีแสดง Process Crash ใน UI
- วิธี Resolve Path ของ Agent ใน Development (ทดสอบ Packaged Path จริงใน M7)

---

## 10. Rust Backend Design

### 10.1 Module Responsibilities

| Module                      | หน้าที่                                   |
| --------------------------- | ----------------------------------------- |
| `main.rs`                   | Entry Point และเริ่ม Protocol Runtime     |
| `lib.rs`                    | รวม Library Modules เพื่อให้ Test ได้ง่าย |
| `protocol/`                 | อ่าน/เขียน JSONL และนิยาม Message Types   |
| `commands/`                 | Validate และ Dispatch Commands            |
| `network/discovery.rs`      | ค้นหา Network Adapter                     |
| `network/adapter.rs`        | ข้อมูล Interface และสถานะ                 |
| `network/address.rs`        | IP, Gateway, DNS                          |
| `monitoring/engine.rs`      | Lifecycle และ Coordinator ของ Monitoring  |
| `monitoring/health.rs`      | Health Status                             |
| `monitoring/latency.rs`     | Latency Measurement                       |
| `monitoring/packet_loss.rs` | Packet Loss Calculation                   |
| `monitoring/traffic.rs`     | Traffic Counters และ Rate                 |
| `events/`                   | สร้างและส่ง Event                         |
| `models/`                   | Data Models และ Types                     |

### 10.2 โครงสร้างโฟลเดอร์ที่เสนอ

```text
rust/
└── network-agent/
    ├── Cargo.toml
    └── src/
        ├── main.rs
        ├── lib.rs
        ├── protocol/
        │   ├── mod.rs
        │   ├── message.rs
        │   ├── reader.rs
        │   └── writer.rs
        ├── commands/
        │   ├── mod.rs
        │   ├── network.rs
        │   └── monitoring.rs
        ├── network/
        │   ├── mod.rs
        │   ├── discovery.rs
        │   ├── adapter.rs
        │   └── address.rs
        ├── monitoring/
        │   ├── mod.rs
        │   ├── engine.rs
        │   ├── health.rs
        │   ├── latency.rs
        │   ├── packet_loss.rs
        │   └── traffic.rs
        ├── events/
        │   ├── mod.rs
        │   └── manager.rs
        └── models/
            ├── mod.rs
            ├── network.rs
            ├── health.rs
            ├── statistics.rs
            └── event.rs
```

ไม่จำเป็นต้องสร้างทุกไฟล์ตั้งแต่วันแรก ควรเพิ่ม Module เมื่อมีหน้าที่จริง เพื่อไม่ให้เกิดโครงสร้างซับซ้อนก่อนมี Implementation

### 10.3 Rust Learning Topics

เรียนตาม Milestone ที่ต้องใช้ (รายละเอียดใน Section 17):

| หัวข้อ                                                                                                                                                           | Milestone                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Variables, Mutability, Data Types, Ownership, Borrowing, Struct/Enum, Pattern Matching, `Option`/`Result`, Error Handling, Collections, Modules, Traits/Generics | เรียนเมื่อใช้จริงใน M1–M11 (M0 เป็นแนวทางสอน) |
| Serde, Standard I/O และ Streams, Testing                                                                                                                         | M1                                            |
| `windows-rs`, `unsafe`, FFI Buffers                                                                                                                              | M2                                            |
| `std::thread`, Channel, `Instant`                                                                                                                                | M3                                            |
| Socket, ICMP API                                                                                                                                                 | M4                                            |
| Socket Options (`IP_UNICAST_IF`), ทบทวน Async/Tokio                                                                                                              | M5                                            |

Concurrency Model เริ่มด้วย `std::thread` + channel และทบทวนที่ M5 ว่าควรย้ายไป Tokio หรือไม่ โดยตัดสินจากจำนวน Probe พร้อมกันและความซับซ้อนของ Timeout จริง

---

## 11. Windows Network Programming

### 11.1 Windows APIs ที่คาดว่าจะใช้

| API / Technology       | จุดประสงค์                                   |
| ---------------------- | -------------------------------------------- |
| `GetAdaptersAddresses` | อ่าน Adapter และ Address Information         |
| `GetIfTable2`          | อ่าน Interface Statistics / Traffic Counters |
| Windows Sockets        | Network Connectivity และ Socket-based Probes |
| `windows-rs`           | เรียก Windows APIs จาก Rust                  |

ต้องตรวจสอบ API Signature, Feature Flags และ Version ของ `windows-rs` ตามเวอร์ชันที่เลือกจริงในช่วง Implementation

### 11.2 Interface Identity

- ควรใช้ Interface GUID หรือ Identifier ที่คงที่ มากกว่าการใช้ชื่อ Adapter เป็น Identity
- ชื่อ Adapter และ Description อาจเปลี่ยนได้
- ต้องจัดการกรณี Adapter หายไปแล้วกลับมาใหม่
- ต้องแยก Interface Index, GUID และชื่อที่ใช้แสดงผลให้ชัดเจน
- ต้องทดสอบว่า Identifier ที่เลือกยังคงเสถียรหลัง Disable/Enable หรือ Reconnect

### 11.3 Interface Classification

ต้องแยก Wi-Fi, Ethernet และ Other โดยอิงข้อมูลจาก Windows API ที่เหมาะสม ไม่ควรใช้การเดาจากชื่อ Adapter เช่นคำว่า `Wi-Fi` หรือ `Ethernet` เพียงอย่างเดียว

### 11.4 Interface-aware Health Check

นี่เป็น Technical Risk สำคัญที่สุดของโครงการ

การเลือก Interface เพื่อ Monitor ไม่ได้รับประกันว่า Request ที่ใช้ตรวจ Internet จะออกผ่าน Interface นั้น เพราะ Windows Routing Table อาจเลือก Default Route ของอีก Interface

แนวทางที่ต้องศึกษาและทดสอบ:

- Gateway Probe ต้องใช้ Gateway ของ Interface นั้น
- DNS Probe ต้องระบุ DNS Resolver ที่ต้องการทดสอบ
- Internet Probe ต้องพิจารณาการ Bind Source IP หรือวิธีผูกกับ Interface
- Source IP Binding เพียงอย่างเดียวอาจยังไม่รับประกันพฤติกรรม Routing ในทุกกรณี ต้องตรวจสอบผลกับ Windows จริง
- ต้องทดสอบ Wi-Fi + Ethernet พร้อมกัน และยืนยันว่าแต่ละ Probe ใช้เส้นทางตามที่ออกแบบ

ห้ามแสดงผลว่า Internet ของ Interface ใด Online หาก Probe จริงอาจออกผ่าน Interface อื่นโดยไม่ทราบ

---

## 12. Monitoring Specification

### 12.1 Health Status ต้องแยกชั้น

1. **Adapter State** — Adapter เชื่อมต่อ/เปิดใช้งานอยู่หรือไม่
2. **Gateway Reachability** — ติดต่อ Gateway ของ Interface ได้หรือไม่
3. **DNS Resolution** — Resolver ตอบคำถาม DNS ได้หรือไม่
4. **Internet Connectivity** — ออกไปยังปลายทาง Internet ที่กำหนดได้หรือไม่
5. **Captive Portal** — ถูก Redirect หรือมีหลักฐานว่าต้อง Login หรือไม่

ห้ามรวมทุกอย่างเป็น Online/Offline ค่าเดียว เพราะจะทำให้แยกสาเหตุไม่ได้

### 12.2 Sampling Interval เบื้องต้น

ค่าต่อไปนี้เป็น Default Proposal สำหรับ Prototype ไม่ใช่ค่าที่ล็อกถาวร

| Metric             |                  Interval เริ่มต้น |
| ------------------ | ---------------------------------: |
| Adapter Status     |                           5 วินาที |
| IP / Gateway / DNS |                          15 วินาที |
| Traffic Counters   |                           1 วินาที |
| Gateway Health     |                           5 วินาที |
| DNS Health         |                          10 วินาที |
| Internet Health    |                          10 วินาที |
| Event Detection    | Event-driven หรือรอบตรวจที่เหมาะสม |

ควรหลีกเลี่ยงการ Poll ทุก Metric ด้วย Interval เดียวกัน เพราะข้อมูลแต่ละชนิดเปลี่ยนด้วยความถี่ไม่เท่ากัน

### 12.3 Traffic Calculation

ใช้ Interface Counters จาก `GetIfTable2` หรือ API ที่เหมาะสม

คำนวณจาก Counter Difference ระหว่างสอง Sample:

```text
Download Mbps = (Received Bytes Difference × 8) / Elapsed Seconds / 1,000,000
Upload Mbps   = (Sent Bytes Difference × 8) / Elapsed Seconds / 1,000,000
```

ข้อควรระวัง:

- Counter เป็น Traffic รวมของ Interface ไม่ใช่ Internet Speed Test
- จัดการ Counter Reset หรือ Interface Restart
- หาก Counter ลดลง ต้องไม่สร้างค่าติดลบหรือ Spike ผิดปกติ
- คำนวณจากเวลาที่ผ่านจริง ไม่สมมติว่า Interval ตรงเป๊ะ
- แยก Received/Download และ Sent/Upload ให้สม่ำเสมอทั้งระบบ

### 12.4 Latency

- ต้องกำหนดปลายทางที่วัดให้ชัด เช่น Gateway หรือ Endpoint ที่ใช้ตรวจ Internet
- แสดงให้ผู้ใช้รู้ว่า Latency ที่เห็นวัดไปยังปลายทางใด
- ค่า Timeout และ Sampling ต้องกำหนดอย่างเหมาะสม
- แยก Gateway Latency ออกจาก Internet Latency หากมีทั้งสองประเภท

### 12.5 Packet Loss

ไม่ควรใช้ Probe ครั้งเดียวแล้วสรุปเป็น Packet Loss

สูตร:

```text
Packet Loss (%) = (Failed Probes / Total Probes) × 100
```

ตัวอย่าง: ส่ง 10 Probes และล้มเหลว 2 ครั้ง จะได้ Packet Loss 20%

ต้องกำหนด Window/จำนวน Probe และแสดง `Unknown` เมื่อมีข้อมูลไม่เพียงพอ แทนการแสดง 0% โดยไม่มีหลักฐาน

### 12.6 Captive Portal

- Gateway Online ไม่ได้แปลว่า Internet Online
- HTTPS Failure เพียงอย่างเดียวไม่ได้ยืนยันว่าเป็น Captive Portal
- `login_required` ควรอาศัยหลักฐาน เช่น HTTP Redirect หรือผลจาก Captive Portal Detection Endpoint
- ต้องแยก `offline`, `login_required` และ `unknown`
- อย่าพยายาม Login หรือส่ง Credentials แทนผู้ใช้ใน MVP

---

## 13. Data Models

ตัวอย่าง TypeScript Models สำหรับ Data Contract ฝั่ง Frontend โดยต้องรักษาความหมายให้ตรงกับ Rust Models

### 13.1 Network Interface

```ts
type NetworkInterface = {
  id: string // Interface GUID หรือ Stable Identifier
  name: string
  description: string
  type: 'wifi' | 'ethernet' | 'other'
  status: 'connected' | 'disconnected' | 'disabled' | 'unknown'
  ipv4: string | null
  gateway: string | null
  dns: string[]
  isSelected: boolean
}
```

ข้อเสนอ: `isSelected` อาจเป็น UI State มากกว่าจะเป็นข้อมูลจาก Rust Backend ควรพิจารณาแยก Selection State ออกจาก Domain Model เพื่อไม่ให้ Backend ต้องรับผิดชอบสถานะการเลือกของ UI

### 13.2 Network Statistics

```ts
type NetworkStatistics = {
  interfaceId: string
  downloadMbps: number
  uploadMbps: number
  receivedBytes: number
  sentBytes: number
  latencyMs: number | null
  packetLossPercent: number | null
  timestamp: string
}
```

ควรพิจารณาแยก Latency/Packet Loss ตาม Probe Target หากระบบมีทั้ง Gateway และ Internet Probe

### 13.3 Health Status

```ts
type HealthStatus = {
  interfaceId: string
  adapter: 'online' | 'offline' | 'unknown'
  gateway: 'reachable' | 'unreachable' | 'unknown'
  dns: 'working' | 'failed' | 'unknown'
  internet: 'online' | 'offline' | 'login_required' | 'unknown' | 'not_checked'
  checkedAt: string
}
```

`not_checked` ใช้เมื่อ M5 ต้องใช้ Fallback: Interface ที่ไม่ใช่ Default Route จะไม่ถูกตรวจ Internet เพราะพิสูจน์ไม่ได้ว่า Probe ออกเส้นนั้นจริง ต้องแยกจาก `unknown` (ตรวจแล้วแต่ข้อมูลไม่พอ)

### 13.4 Network Event

```ts
type NetworkEvent = {
  id: string
  interfaceId: string
  type:
    | 'connected'
    | 'disconnected'
    | 'internet_lost'
    | 'internet_restored'
    | 'gateway_lost'
    | 'gateway_restored'
  message: string
  timestamp: string
}
```

### 13.5 Timestamp

ควรใช้ ISO 8601 พร้อม Timezone หรือ UTC ให้สม่ำเสมอทั้ง Rust, Electron และ React และแปลงเป็นเวลาท้องถิ่นเฉพาะตอนแสดงผล

---

## 14. Frontend Structure

โครงตาม Template ของ electron-vite (ตรวจกับ Template จริงตอน M1):

```text
src/
├── main/                 # Electron Main + Rust Process Manager
├── preload/              # contextBridge API (window.twinEther)
└── renderer/src/         # React App (โครงด้านล่าง)
```

ภายใน `renderer/src/`:

```text
├── app/
│   ├── App.tsx
│   └── routes.tsx
├── components/
│   ├── ui/               # shadcn/ui components (สร้างโดย shadcn CLI)
│   ├── layout/
│   ├── network/
│   ├── charts/
│   └── common/
├── lib/
│   └── utils.ts          # cn() helper ของ shadcn/ui
├── features/
│   ├── dashboard/
│   ├── network/
│   ├── monitoring/
│   └── events/
├── hooks/
│   ├── useNetwork.ts
│   └── useMonitoring.ts
├── stores/
│   └── networkStore.ts
├── services/
│   └── desktop-api.ts
└── types/
    ├── network.ts
    ├── monitoring.ts
    └── event.ts
```

ข้อกำหนด:

- React เรียก `window.twinEther` หรือ API ที่ Preload เปิดเผยเท่านั้น
- ใช้ Component จาก shadcn/ui และ Icon จาก `lucide-react` เป็นหลัก ไม่เพิ่ม UI Library ตัวอื่น
- ไม่เรียก `ipcRenderer` หรือ Node.js จาก Component โดยตรง
- แยก UI State, Monitoring Data และ Event State ให้ชัดเจน
- เมื่อ Subscribe Event ต้อง Unsubscribe เมื่อ Component หรือ Store Lifecycle สิ้นสุด เพื่อป้องกัน Listener ซ้ำ
- ควบคุมการ Update Chart ไม่ให้ Render ถี่จน UI ใช้ Resource สูง

---

## 15. Proposed IPC API ฝั่ง Frontend

```ts
interface TwinEtherAPI {
  getNetworkInterfaces(): Promise<NetworkInterface[]>

  getInterfaceDetails(interfaceId: string): Promise<NetworkInterface>

  startMonitoring(interfaceIds: string[]): Promise<void>

  stopMonitoring(): Promise<void>

  getMonitoringStatus(): Promise<MonitoringStatus>

  // FR-18: Selection Persistence (Main เก็บในไฟล์ Config)
  getSavedSelection(): Promise<string[]>
  saveSelection(interfaceIds: string[]): Promise<void>

  // FR-19: Backend Status และ Restart
  getBackendStatus(): Promise<BackendStatus>
  restartBackend(): Promise<void>
  onBackendStatus(callback: (status: BackendStatus) => void): () => void

  onMonitoringUpdate(callback: (data: NetworkStatistics) => void): () => void

  onNetworkEvent(callback: (event: NetworkEvent) => void): () => void
}

type MonitoringStatus = {
  isMonitoring: boolean
  interfaceIds: string[]
  startedAt: string | null
}

type BackendStatus = 'starting' | 'ready' | 'unavailable'
```

API นี้เป็น Contract ระหว่าง UI กับ Preload เท่านั้น ไม่ควรเปิดเผยรายละเอียด JSONL หรือ Child Process ให้ Renderer รู้

---

## 16. Testing Strategy

### 16.1 Functional / Network Scenarios

| Scenario                              | Expected Result                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Wi-Fi only                            | อ่านข้อมูลและ Monitor ได้                                                                         |
| Ethernet only                         | อ่านข้อมูลและ Monitor ได้                                                                         |
| Wi-Fi + Ethernet                      | Monitor พร้อมกันและแสดงผลแยกกัน                                                                   |
| Wi-Fi disconnect                      | แจ้งสถานะ Wi-Fi ผิดปกติ โดยไม่หยุด Ethernet Monitoring                                            |
| Ethernet disconnect                   | แจ้งสถานะ Ethernet ผิดปกติ โดยไม่หยุด Wi-Fi Monitoring                                            |
| Gateway reachable แต่ Internet หลุด   | Gateway แสดง Reachable / Internet แสดง Offline หรือ Unknown ตามผลตรวจ                             |
| DNS failure                           | DNS แสดง Failed โดยไม่เหมารวมว่า Adapter Disconnected                                             |
| Captive Portal Session หมดอายุ        | ตรวจ Redirect หรือแสดงสถานะที่มีหลักฐานรองรับ                                                     |
| M5 ใช้ Fallback และต่อสองเส้นพร้อมกัน | Interface ที่ไม่ใช่ Default Route แสดง Internet เป็น `not_checked` ไม่ใช่ `online` หรือ `unknown` |
| Adapter หาย/กลับมา                    | ไม่ Crash และอัปเดต Interface List ได้                                                            |
| Counter Reset                         | ไม่มีค่าติดลบหรือ Traffic Spike ที่ผิดปกติจากการ Reset                                            |
| ปิดโปรแกรม                            | Monitoring หยุดและไม่มี Rust Process ค้าง                                                         |

### 16.2 Protocol Tests

- ส่ง JSONL หนึ่งบรรทัดแล้ว Parse ได้
- ส่งหลายบรรทัดใน Chunk เดียวแล้วแยกได้
- Message เดียวถูกแบ่งหลาย Chunk แล้วประกอบกลับได้
- JSON ไม่ถูกต้องแล้วจัดการ Error ได้
- Request ID จับคู่ Response ถูกต้อง
- Request Timeout แล้ว Pending Entry ถูกลบ
- Rust Exit แล้ว Pending Requests ถูก Reject
- stdout ไม่มี Log ปะปนกับ Protocol
- stderr แยกจาก stdout
- Backpressure ไม่ทำให้ Message สูญหาย
- Shutdown แล้ว Process Exit ตามปกติ

### 16.3 Critical Integration Test

เปิด Wi-Fi และ Ethernet พร้อมกัน แล้วตรวจสอบว่า Health Checker ของแต่ละ Interface ใช้เส้นทาง/Source ตามที่ออกแบบไว้จริง ไม่ได้ส่ง Request ทุกตัวผ่าน Default Route เดียวโดยไม่ตั้งใจ

---

## 17. Roadmap แบบ Vertical Slice

### 17.1 หลักการ

- **แต่ละ Milestone ต้องจบด้วยแอปที่เปิดใช้งานได้** และมีความสามารถมากกว่า Milestone ก่อนหน้า
- **เรียนเฉพาะสิ่งที่ Milestone นั้นต้องใช้** หัวข้อที่ยังไม่ได้ใช้ให้รอไปก่อน
- **M0 เป็นแนวทางสอนระหว่างทำ M1–M11** อธิบายพื้นฐานและเหตุผลก่อนใช้ โดยเฉพาะ Ownership และความปลอดภัยก่อนแตะ `unsafe`/FFI
- งานที่มีความเสี่ยงสูงให้เริ่มด้วย **Spike** (Prototype สั้นๆ เพื่อพิสูจน์ความเป็นไปได้) ก่อนเขียนลงแอปจริง
- แต่ละ Milestone มี: เป้าหมาย, สิ่งที่ผู้ใช้ได้, สิ่งที่ต้องเรียน, งาน และ Definition of Done

### 17.2 ภาพรวม

| Milestone | ชื่อ            | สิ่งที่ผู้ใช้ได้                                 | Release                           |
| --------- | --------------- | ------------------------------------------------ | --------------------------------- |
| M0        | เรียนระหว่างทำ  | เข้าใจโค้ดจริงทีละชิ้นตลอด M1–M11                |                                   |
| M1        | Skeleton        | แอปเปิดได้ คุยกับ Rust Agent ได้                 |                                   |
| M2        | Discovery       | เห็น Adapter ทุกตัว พร้อมสถานะ, IP, Gateway, DNS |                                   |
| M3        | Traffic         | Download/Upload Mbps แบบ Real-time ต่อ Interface | **Release 1 — ใช้งานประจำวันได้** |
| M4        | Local Health    | Gateway/DNS Health และ Gateway Latency           |                                   |
| M5        | Internet Health | Internet Health แยกตาม Interface (หรือ Fallback) |                                   |
| M6        | Diagnostics     | Packet Loss, Captive Portal, Event Log           |                                   |
| M7        | Package         | Installer สำหรับ Windows 11 x64                  | **Release 2 — MVP ครบ**           |
| M8        | Manual Switch   | เลือกเส้นหลักเองได้                              | ช่วงที่ 2                         |
| M9        | Auto Failover   | สลับเส้นอัตโนมัติเมื่อเส้นหลักเสีย               | ช่วงที่ 2                         |
| M10       | Portal DNS      | Wi-Fi ที่ต้อง login portal ใช้ได้แม้ต่อ Ethernet | ช่วงที่ 2                         |
| M11       | Per-app Routing | แบ่งเส้นตามแอปผ่าน Local Proxy                   | ช่วงที่ 2                         |

---

### M0 — เรียนระหว่างลงมือทำ (ใช้ตลอด M1–M11)

**เป้าหมาย:** เข้าใจโค้ดของแอปจริงไปพร้อมกับพัฒนา ไม่ต้องเรียนคอร์สหรือทำแบบฝึกแยกให้จบก่อนเริ่ม M1

- เริ่มลงมือที่ M1 ได้เลย แบ่งงานเป็นชิ้นเล็กที่อธิบายและตรวจผลได้
- ทุกชิ้นอธิบายว่าฟังก์ชันทำอะไร รับอะไร คืนอะไร ใครเรียก และข้อมูลไหลไปไหน
- อธิบายเหตุผลที่เขียนแบบนี้ รวมถึงผลถ้าเลือกวิธีอื่น โดยเชื่อมกับพื้นฐาน Full Stack ที่น้องรู้จัก
- Rust: สอน Ownership, Borrowing, `Option`/`Result`, Struct/Enum และหัวข้ออื่นตอนโค้ดชิ้นนั้นต้องใช้; Rust Book และ rustlings เป็นแหล่งเสริมเมื่อจำเป็น ไม่ใช่งานบังคับก่อนเริ่ม
- Electron: อธิบาย Main, Preload, Renderer, IPC และขอบเขตสิทธิ์ผ่านโค้ดจริงใน M1
- Network: อธิบาย IP, Gateway, DNS และ Routing เมื่อใช้จริง; เก็บค่าจากเครื่องเพื่อเทียบตอน M2
- ก่อนแตะ `unsafe`/FFI ใน M2 ให้อธิบาย Ownership และข้อกำหนดด้านหน่วยความจำที่เกี่ยวข้องกับโค้ดจุดนั้นก่อน

**Definition of Done:** ตรวจความเข้าใจเป็นรายชิ้นจากการอธิบายหน้าที่และเหตุผลของโค้ด ไม่มีด่านสอบ M0 แยกก่อนเริ่มแอป

---

### M1 — Skeleton

**เป้าหมาย:** Electron กับ Rust Agent คุยกันผ่าน JSONL ได้ครบวงจร พร้อม Lifecycle ที่ถูกต้อง

**สิ่งที่ผู้ใช้ได้:** แอปเปิดขึ้นมาแสดงสถานะ Backend (Ready / Unavailable) และมีปุ่ม Restart

**สิ่งที่ต้องเรียน**

- Rust: `serde` / `serde_json`, Enum สำหรับ Message Types, `BufRead` อ่าน stdin ทีละบรรทัด, `Result` และ Error Propagation, การเขียนลง stdout กับ stderr ให้ถูกช่อง
- Electron/Node: `child_process.spawn()`, Line Buffering ของ stdout, Pending Request Map, Timeout, stdin Backpressure
- Frontend: โครงของ electron-vite, ตั้งค่า Tailwind + shadcn/ui + Lucide

**งาน**

- [x] ตรวจสอบและ Pin เวอร์ชัน Electron, electron-vite, Vite, React, Tailwind, shadcn/ui, electron-builder ให้เข้ากันได้
- [x] สร้างโปรเจกต์ด้วย Template ของ electron-vite (React + TypeScript)
- [x] ตั้งค่า Tailwind, shadcn/ui และ `lucide-react`
- [x] สร้าง Rust Crate `network-agent`
- [x] Agent ส่ง `ready` Event เมื่อพร้อม
- [x] รองรับ Command `ping` (ใช้ทดสอบ) และ `shutdown`
- [x] Electron Spawn Agent ตอน App Start, รอ `ready` พร้อม Timeout
- [x] Line Buffering + Pending Request Map + Request Timeout
- [x] Agent Exit/Crash → Reject Pending Requests, Mark Backend Unavailable, แสดงใน UI
- [x] ปุ่ม Restart ปิด Process เดิมและเปิดใหม่อย่างปลอดภัย
- [x] App Quit → ส่ง `shutdown` → รอ Graceful Timeout → Force Kill
- [x] Protocol Tests ตาม Section 16.2

**Definition of Done**

- ปิดแอปแล้วไม่มี `network-agent.exe` ค้างใน Task Manager
- Kill Agent จาก Task Manager แล้ว UI แสดง Unavailable และกด Restart แล้วกลับมาใช้ได้
- stdout ของ Agent มีแต่ JSONL ไม่มี Log ปน

---

### M2 — Discovery

**เป้าหมาย:** อ่าน Adapter จริงจาก Windows และแสดงผล

**สิ่งที่ผู้ใช้ได้:** หน้ารายการ Adapter ทุกตัว พร้อมประเภท, สถานะ, IPv4, Gateway, DNS และเลือก Interface ที่จะ Monitor ได้ (จำไว้ข้ามการเปิดแอป)

**สิ่งที่ต้องเรียน**

- Rust: `windows-rs` Feature Flags, `unsafe` Block, Buffer ที่ต้องจองขนาดตามที่ API บอก, การเดิน Linked List ของ `IP_ADAPTER_ADDRESSES`, การห่อ `unsafe` ไว้ใน Module เดียวแล้วเปิด API ที่ Safe ออกไป
- Network: Interface Index vs GUID vs ชื่อที่แสดงผล, `IfType` และ `OperStatus`
- Electron: เก็บ Config ใน `app.getPath('userData')`

**งาน**

- [x] เรียก `GetAdaptersAddresses` ผ่าน `windows-rs`
- [x] Classification จาก `IfType` (เช่น `IF_TYPE_IEEE80211` = Wi-Fi, `IF_TYPE_ETHERNET_CSMACD` = Ethernet) ไม่เดาจากชื่อ
- [x] Map `OperStatus` เป็น `connected` / `disconnected` / `disabled` / `unknown`
- [x] อ่าน IPv4, Gateway, DNS Servers
- [x] ใช้ InterfaceGuid เป็น Stable Identifier และเทียบกับ Windows
- [x] ยืนยัน GUID คงเดิมหลัง Disable/Enable (ผู้ใช้ทดสอบบน Windows จริง)
- [x] Command `get_network_interfaces` และ `get_interface_details`
- [x] UI รายการ Interface ด้วย shadcn/ui (Card, Badge, Checkbox)
- [x] บันทึก/โหลด Interface Selection จากไฟล์ Config

**Definition of Done**

- [x] IPv4, Gateway และ DNS ของ adapter ที่มี default gateway ตรงกับ `ipconfig /all` ที่เก็บระหว่างทำ M2
- [x] Disable/Enable Adapter แล้ว Identity ไม่เปลี่ยน และแอปไม่ Crash (ผู้ใช้ยืนยันผล)
- [x] ปิดเปิดแอปแล้ว Interface ที่เลือกไว้ยังถูกเลือกอยู่

**ผลตรวจ 2026-12-03:** Node 7 เคส, Rust 3 เคส, lint, build และ Windows x64 smoke test ผ่าน; npm audit 0 รายการ ผู้ใช้ยืนยันว่าเทสต์ Disable/Enable บน Windows จริงผ่าน

---

### M3 — Traffic (Release 1)

**เป้าหมาย:** แสดง Download/Upload แบบ Real-time ต่อ Interface — จุดแรกที่แอปให้ข้อมูลที่ `ipconfig` ให้ไม่ได้

**สิ่งที่ผู้ใช้ได้:** Dashboard แสดง Mbps และกราฟ 5 นาทีล่าสุดของแต่ละ Interface ที่เลือก

**สิ่งที่ต้องเรียน**

- Rust: `std::thread`, `std::sync::mpsc` Channel, `std::time::Instant`, การหยุด Thread อย่างสะอาด
- Electron: Forward Event จาก Agent ไป Renderer, Subscribe/Unsubscribe
- Frontend: React state, Ring Buffer, Recharts, จำกัด Render Rate

**งาน**

- [x] อ่าน Counter ด้วย `GetIfEntry2` / `GetIfTable2` (InOctets / OutOctets)
- [x] คำนวณ Rate ตาม Section 12.3 รวมถึงกรณี Counter Reset และใช้เวลาที่ผ่านจริง
- [x] Command `start_monitoring` / `stop_monitoring` และ Event `monitoring_update` ทุก 1 วินาที
- [x] Store เก็บ Sample 5 นาทีล่าสุดต่อ Interface (Ring Buffer)
- [x] Dashboard Card + Chart ต่อ Interface
- [x] ไม่มี Listener ซ้ำเมื่อ Component Mount/Unmount หลายรอบ

**Definition of Done**

- [x] ตัวเลข Mbps ใกล้เคียงกราฟ Network ใน Task Manager (ความต่างเล็กน้อยจากรอบ Sampling ถือว่ายอมรับได้) — Ethernet 8.8 vs 8.93 Mbps, Wi-Fi 8.4 vs 8.68 Mbps (docs/acceptance/m3-m5-acceptance-th.md)
- [x] ถอดสาย Ethernet ระหว่าง Monitor แล้วแอปไม่ Crash (ผู้ใช้ยืนยัน)
- [x] ตรวจ Wi-Fi และยืนยันว่ากราฟ Wi-Fi ยังวิ่งเมื่อถอดสาย Ethernet — ตรวจบนตัวติดตั้ง M7 (`verify-m7-ethernet-drop.mjs`): Ethernet ออฟไลน์ใน ~13 วินาที Wi-Fi ยังรับข้อมูลและ Internet OK
- [x] **ใช้แอปนี้ในชีวิตประจำวันได้อย่างน้อย 1 สัปดาห์** แล้วจดสิ่งที่อยากได้เพิ่มไว้ทบทวน Scope

**ผลตรวจ 2026-12-03:** Node 9 เคส, Rust 5 เคส, lint, build, npm audit 0 รายการ และทดสอบ .exe กับ traffic จริงบน Ethernet ผ่าน ผู้ใช้ยืนยันว่าเทสต์บน Ethernet ผ่าน เคสถอดสายขณะ Wi-Fi วิ่งต่อผ่านการจำลองใน Rust และยังรออุปกรณ์ Wi-Fi เพื่อเทสต์สองการ์ดจริง

---

### M4 — Local Health

**สถานะ 2026-12-04:** พัฒนา Gateway/DNS IPv4 แล้ว; ผู้ใช้ให้พักการตรวจรับ M3 เพื่อเดินหน้าช่วงนี้ โดยยังไม่ถือว่า M3 ผ่านครบ

**เป้าหมาย:** ตรวจชั้นที่อยู่ภายในเครือข่ายของแต่ละ Interface (Adapter → Gateway → DNS)

**สิ่งที่ผู้ใช้ได้:** สถานะ Gateway และ DNS แยกตาม Interface พร้อม Gateway Latency

**สิ่งที่ต้องเรียน**

- Network: ICMP Echo, DNS Query ผ่าน UDP พื้นฐาน, Timeout
- Rust: เรียก ICMP API ของ Windows, Socket ที่ Bind กับ Source IP

**งาน**

- [x] Gateway Probe ด้วย `IcmpSendEcho2Ex` ระบุ Source Address ของ Interface (ต้องยืนยันว่าไม่ต้องใช้ Admin)
- [x] DNS Probe ส่ง Query ไปที่ DNS Server ของ Interface นั้นโดยตรง
- [x] Gateway Latency
- [x] แยกสถานะ `adapter` (Windows link), `gateway`, `dns` และไม่ใช้ผล Probe ไปเปลี่ยนสถานะ Link
- [x] Sampling Interval แยกตาม Metric: Traffic 1 วินาที, Gateway 5 วินาที, DNS 10 วินาที (เริ่มรอบถัดไปหลังรอบเดิมจบ ไม่มีคำขอซ้อน)

**ข้อสรุป implementation M4 (2026-12-04)**

- Gateway: `IcmpSendEcho2Ex` ระบุ Source IPv4, timeout 750 ms; แสดง `< 1 ms` เมื่อ Windows คืน RTT 0 และแยก `no_reply` จาก `unreachable`/API error
- DNS: สร้าง DNS Query แบบ UDP เองสำหรับ A record ของ `example.com`; bind Source IPv4 แล้วถาม DNS IPv4 ตัวแรกที่ตั้งบนการ์ดโดยตรง (ไม่ใช้ OS resolver), timeout 750 ms; ตรวจ transaction ID, question, QR/opcode, compression bounds และความยาวคำตอบ
- DNS `NXDOMAIN`/`SERVFAIL`/`REFUSED` ไม่แสดงเป็นสำเร็จ; truncated UDP แสดงแยก ยังไม่มี TCP fallback; IPv6 แสดงยังไม่รองรับ
- เริ่ม Gateway/DNS Probe เมื่อกด Start Monitoring สำเร็จ เฉพาะ monitored interfaces; Stop ยกเลิก polling และไม่รับผลเก่าข้าม session; ก่อน Start ไม่ส่ง Probe
- งาน Probe อยู่ใน worker thread แยกจาก Traffic/stdout, คิวจำกัด 8 งาน; IPC รับเฉพาะ interface GUID แล้ว Agent อ่าน IP/ปลายทางจริงจาก Windows
- Source binding ใน M4 ยังไม่ถือเป็นการพิสูจน์เส้นทาง Internet ต่อ interface; ยังคง decision gate ใน M5
- ไม่ต้อง Admin บนเครื่องที่ตรวจ; ปัจจุบันทดสอบกับ Ethernet จริงหนึ่งการ์ด

**ประเด็นที่ตัดสินแล้วใน M4**

- สร้าง DNS packet เองและมี unit tests สำหรับ response parser/UDP timeout
- Gateway รอบ 5 วินาที, DNS รอบ 10 วินาที; timeout 750 ms

**Definition of Done**

- ตั้ง DNS ปลอมใน Router หรือบล็อก DNS แล้วแอปแสดง DNS Failed โดยไม่บอกว่า Adapter Disconnected
- Gateway Latency ใกล้เคียงกับ `ping <gateway>` ที่รันเอง

**การตรวจรับ:** Rust unit tests ครอบคลุม DNS timeout, malformed/ผิด transaction, compression loop และ DNS error codes; Node integration ตรวจ Gateway/DNS จริงพร้อม traffic และการปิด process; UI จำลอง Gateway timeout/DNS failed แยกจาก Link ผ่าน ยังไม่เปลี่ยน DNS ของ Router/บล็อก DNS จริง และยังไม่ได้ทดสอบสองการ์ดจริง

อ้างอิง API: [Microsoft IcmpSendEcho2Ex](https://learn.microsoft.com/en-us/windows/win32/api/icmpapi/nf-icmpapi-icmpsendecho2ex) และ [DNS RFC 1035](https://www.rfc-editor.org/rfc/rfc1035.html)

---

### M5 — Internet Health + Interface Binding

**สถานะ 2026-12-05:** M5 implement และตรวจรับครบแล้วตามขอบเขตด้านล่าง; ไม่ปิดเงื่อนไขใช้จริงหนึ่งสัปดาห์ของ M3 และยังไม่เริ่ม M6

**ขอบเขตที่ผู้ใช้ยืนยัน 2026-12-05:** ทำ M5 ให้ครบเฉพาะสิ่งจำเป็นต่อการใช้งาน หลังหลักฐานสอง ISP/Default Route switching ผ่านแล้ว ให้ตรวจ Internet แยก Interface จริงในแอป

**สิ่งที่ผู้ใช้ได้:** Internet Status และ HTTPS Latency ของการ์ดที่เลือกติดตามแต่ละใบ แม้ไม่ใช่ Default Route; การ์ด Offline หรือ Probe เสียต้องไม่ปิดบังผลของเส้นที่ยังใช้งานได้

**Implementation**

- Start/Stop ตาม Monitoring และเฉพาะ Interface GUID ใน Session ปัจจุบัน; ไม่รับ URL/IP ปลายทางจาก Renderer
- ใช้ https://api.ipify.org/ ผ่าน DNS IPv4 ตัวแรกของการ์ดนั้น (UDP bound Source + IP_UNICAST_IF, deadline 750 ms) และ Verified HTTPS ที่ตรวจ Certificate/Hostname/HTTP response ตามปกติ
- TCP/HTTPS bind Source IPv4 และ Interface Index, ตรวจ Socket Option readback, local socket และ constrained Route ก่อน/หลัง; ถ้าผูก Interface ไม่สำเร็จ ไม่ retry แบบ Unbound
- ใช้ Session generation/Route epoch/Source snapshot ทิ้งผลเก่าเมื่อ Stop/Start หรือการเชื่อมต่อเปลี่ยน; ผลกำกวมเป็น Unknown และไม่แสดง Latency
- คง std::thread: Internet workers สองตัว + bounded queue แยกจาก Traffic/local health; Renderer ส่งทีละ Interface ไม่เกินสองคำขอพร้อมกัน และ poll รอบถัดไปหลังผลของการ์ดนั้นกลับ +10s
- HTTPS Latency รวม TCP/TLS/HTTP ไม่รวม DNS และไม่เรียกว่า ICMP Ping; failed endpoint/DNS/TLS ไม่สรุปว่า Internet ทุกปลายทางเสีย
- ไม่ต้อง Admin และไม่แก้ Route/Metric/DNS configuration ของ Windows ระหว่างใช้งาน

**งานและตรวจรับ**

- [x] Binding Spike สอง ISP/Public IP ต่างกัน, Source/Socket/Route checks และ Counter ประกอบ ผ่าน 18/18; Default Route LAN → Wi-Fi → LAN ผ่านเมื่อ 2026-12-05 (docs/acceptance/m3-m5-acceptance-th.md)
- [x] ทบทวน Runtime แล้วคง std::thread/คิวจำกัด; ไม่เพิ่ม Tokio
- [x] Implement per-interface DNS/HTTPS, worker และ UI แยกผลตามการ์ด
- [x] ตรวจรับ automated และ packaged สอง ISP ของ implementation ใหม่ผ่าน: Node36/36, Rust26/26, lint/typecheck/build/package และ Light/Dark
- [x] ยืนยัน failure isolation (บล็อก DNS เฉพาะ Wi-Fi แล้ว LAN ยัง OK), Default Route LAN → Wi-Fi → LAN, DNS recovery และ Start/Stop/Session isolation; คืนค่าระบบครบ

**ไม่นับเป็นข้อค้างของ M5:** Custom Endpoint, Speed Test, แสดง Public IP ใน UI, เปลี่ยน Route/Failover, Packet Loss, Captive Portal และ Event Log ไม่จำเป็นต่อ Internet Health รอบนี้; งาน Diagnostics/Control ยังคงอยู่ใน M6/M8–M11 ตาม roadmap

**หลักฐาน CLI เดิม:** rust/binding-spike เป็นเครื่องมือเก็บหลักฐานเฉพาะเครื่อง ใช้ OS DNS และมี gate flag pending แบบ hardcoded; flag นี้ไม่ใช่สวิตช์เปิดความสามารถในแอป และไม่ต้องทำระบบ Auto Gate เพิ่มเพื่อปิด M5

---

### M6 — Diagnostics

**สถานะ 2026-12-11:** Implement M6 ครบทั้ง Gateway Packet Loss, Captive Portal และ Event Log; automated/controlled/UI และ live สองการ์ดผ่าน ผลตรวจดู docs/acceptance/m6-acceptance-th.md; ยังไม่ประกาศผ่าน DoD เครือข่ายจริงทั้งหมด เพราะยังไม่มีหลักฐาน Wi-Fi หอหมดอายุจริงแล้ว Redirect

**เป้าหมาย:** เพิ่มข้อมูลช่วยวิเคราะห์ปัญหา

**สิ่งที่ผู้ใช้ได้:** Packet Loss, สถานะ Login Required ของ Captive Portal และ Event Log

**สิ่งที่ต้องเรียน**

- Network: HTTP Redirect, หลักการ Captive Portal Detection (เช่น NCSI ของ Windows ใช้ `http://www.msftconnecttest.com/connecttest.txt`)

**งาน**

- [x] Packet Loss จาก Probe Window ตาม Section 12.5 แสดง `Unknown` เมื่อข้อมูลไม่พอ
- [x] Captive Portal Detection ตาม Section 12.6 (ใช้ Binding เดียวกับ M5)
- [x] Event Detection: connected/disconnected, gateway_lost/restored, internet_lost/restored
- [x] Event Log จำกัด 500 รายการ

**ขอบเขต Event Log:** เก็บเฉพาะการ์ดใน Monitoring Session; สถานะแรกเป็น baseline ไม่สร้างเหตุการณ์, Unknown/Unsupported/Agent error ไม่ตีความเป็น outage; Traffic เป็นหลักฐาน Link ที่ใหม่กว่า Discovery และตอน Link หลุดไม่สร้าง Gateway/Internet loss ซ้ำจากผลเก่า หลัง Link/Source เปลี่ยนให้ตั้ง Health baseline ใหม่ Internet event ระบุว่าเป็นผล Probe ของ Endpoint ไม่ยืนยันว่า Internet ทุกปลายทางเสีย

เก็บในหน่วยความจำสูงสุด 500 รายการล่าสุด แสดงใหม่ก่อน; Stop เก็บ log ไว้ดูต่อ, Start สำเร็จรอบใหม่ล้าง log (Start ล้มเหลวไม่ล้าง), สลับหน้า/ธีมไม่ล้าง; ปิดแอปหรือ Restart Agent แล้ว Workspace/log เริ่มใหม่ ไม่มี persistence/export

**ผลตรวจ Event Log 2026-12-11:** Node 45/45 (Event Log ใหม่ 9 เคส รวม 2,000 transitions เหลือ 500), lint/typecheck/build และ Windows x64 unpacked ผ่าน; UI จำลอง Gateway/Internet loss/recovery และ Link unplug/reconnect แยกการ์ด, navigation/Stop/failed Start/new Start ผ่าน; axe Light/Dark ที่ 1440/1024/768 ไม่มี findings และไม่มี horizontal overflow; packaged Ethernet+TP-Link Wi-Fi ตรวจ Internet OK ทั้งคู่ สลับหน้า/ธีมและ Stop ผ่าน ไม่มี page errors โดยใช้ config ทดสอบแยก ไม่เปลี่ยนค่าเครือข่ายจริง ผลทดสอบเครือข่ายจริงรอบถัดไปอยู่ด้านล่าง

**ตรวจด้วย Computer Use บนเครื่องจริง 2026-12-11:** ปิด TP-Link Wi-Fi Adapter ผ่าน Network Connections ได้ Wi-Fi Disconnected 21:13:20 เพียงหนึ่งเหตุการณ์; เปิดการ์ดคืนแล้ว Windows ไม่ auto-connect ผู้ใช้เชื่อมต่อเครือข่ายเดิมให้ ได้ Wi-Fi Connected 21:15:11 และ Internet OK กลับมา ผู้ใช้ถอดสาย Ethernet จริงได้ Disconnected 21:16:30 โดย Wi-Fi ยัง Internet OK/traffic วิ่ง และเสียบกลับได้ Ethernet Connected 21:17:14 ครบวงจร ไม่มี Gateway/Internet loss ซ้ำตาม Link ที่หลุด Monitoring/ประวัติเดิมอยู่ต่อและสลับหน้าดูได้ หลังคืนค่าทั้ง Ethernet/Wi-Fi มี Gateway/DNS/Internet OK และเปิด Monitoring/หน้าเหตุการณ์ไว้ให้ใช้ต่อ

ระหว่างรอทดสอบมี Ethernet HTTPS Probe timeout/restored เป็นช่วง ๆ ก่อนปิด Wi-Fi ด้วย (21:11–21:13); แสดงตามผล Endpoint Probe ไม่ใช้เป็นหลักฐานว่า Internet ทั้งเส้นดับ ไม่ได้จำลอง Gateway failure จริงในรอบนี้ จำกัด 500 รายการยืนยันด้วย automated stress test ไม่ใช่ปล่อยครบวันจริง

**รายละเอียดที่ตัดสินใน M6 (2026-12-11)**

- Packet Loss ไป Gateway ใช้ 120 วินาที/ขั้นต่ำ 10/สูงสุด 24 ผล ICMP; คง timeout 750 ms และ completion-based Gateway poll เดิม หน้าต่างยาวพอรองรับหลายการ์ดที่ timeout พร้อมกัน ไม่ติด Unknown ตลอดเมื่อ loss 100%; IPC/local error ไม่นับเป็น failed packet, stale เกิน 15 วินาทีเป็น Unknown; reset เมื่อ Session/Source/Gateway/Link เปลี่ยนรวมถึง Traffic Offline ที่ใหม่กว่า Discovery
- Portal ใช้ http://www.msftconnecttest.com/connecttest.txt และ expected body ตรงตัว Microsoft Connect Test; HTTP Redirect ที่มี Location ใช้งานได้หรือ HTTP 511 เป็น login_required, HTTP 200 body ไม่ตรง/HTTP error/timeout/DNS failure/malformed เป็น unknown ไม่ใช้ HTTPS failure สรุป Portal
- DNS และ HTTP ใช้ Source Bind + IP_UNICAST_IF, constrained Route/Epoch/Session/Source validation เดียวกับ HTTPS; คิว Portal แยก 2 workers สูงสุด 4 งานจาก HTTPS, HTTP deadline 5 วินาทีรวม connect timeout 2 วินาที (DNS deadline 750 ms แยก), ไม่ตาม Redirect/ไม่ Login/ไม่ส่ง Location หรือ body ออก IPC; Renderer จำกัด 2 คำขอและ poll 30 วินาทีหลังแต่ละคำขอจบ
- [Microsoft NCSI overview](https://learn.microsoft.com/en-us/windows-server/networking/ncsi/ncsi-overview) เป็นแหล่งอ้างอิง Endpoint; TwinEther เป็น heuristic ของตัวเอง ไม่อ้างว่าเทียบเท่า NCSI ทั้งหมด

**Definition of Done**

- ปล่อยให้ Session ของ Wi-Fi หอหมดอายุแล้วแอปแสดง `login_required` (ไม่ใช่ `offline`) เมื่อมี Redirect
- Event Log ไม่เกิน 500 รายการแม้เปิดทิ้งไว้ทั้งวัน

**ขอบเขตหลักฐานปัจจุบัน:** controlled bound-TCP จำลอง Portal expiry/recovery และ UI login_required/recovery ผ่าน ส่วน Wi-Fi หอหมดอายุจริงยัง Pending; Event Log stress ผ่าน 48 ชั่วโมงตามเวลาจำลอง ไม่ใช่การเปิดเครื่องทิ้งไว้จริง 48 ชั่วโมง ไม่เปลี่ยน DoD หรือปิดหลักฐานที่ยังไม่มี

---

### M7 — Package (Release 2 — MVP ครบ)

**สถานะ 2026-12-12:** ผู้ใช้ปิดรอบส่งมอบ M7 แล้ว: สร้างและติดตั้ง/ถอด Installer บนเครื่องพัฒนาได้ และทดสอบ Failure Scenarios ที่ทำได้บนตัวติดตั้งแล้ว ผลดู docs/acceptance/m7-acceptance-th.md; **ข้อจำกัดที่ยอมรับ:** ไม่ได้ทดสอบบน VM/Windows ที่ไม่มี Node.js หรือ Rust จริง (ใช้ติดตั้งบนเครื่องพัฒนาแล้วรันด้วย PATH ที่ตัด Node/Rust แทน เพราะผู้ใช้ใช้คนเดียว); **ข้อค้างเดียว:** Captive Portal หมดอายุจริง (ข้อค้างเดิมของ M6 รอเหตุการณ์)

**เป้าหมาย:** ติดตั้งบน Windows 11 x64 ได้โดยไม่ต้องมี Development Tool

**งาน**

- [x] Build Rust Agent แบบ Release (x64)
- [x] วาง Agent ใน `extraResources` ของ electron-builder และแก้ Path Resolution ให้ทำงานทั้ง Dev และ Packaged
- [x] สร้าง Installer
- [ ] ทดสอบบน Windows 11 ที่ไม่มี Node.js หรือ Rust (เช่น Windows Sandbox หรือ VM) — ผู้ใช้ตัดสินข้ามเมื่อ 2026-12-12 (ไม่นับว่าผ่าน); ทำแค่ติดตั้งบนเครื่องพัฒนาแล้วรันด้วย PATH ที่ตัด Node/Rust
- [x] ทดสอบ Failure Scenarios ทั้งหมดใน Section 16.1 อีกรอบบน Build ที่ Package แล้ว — ผ่าน Wi-Fi/Ethernet disconnect และ DNS failure; Captive Portal หมดอายุจริงปิดแล้วที่ M6 (2026-12-12, PR #10)

**Definition of Done:** ดู Section 19.2

---

### ช่วงที่ 2 — Route Control

เริ่มได้หลัง M7 เท่านั้น เพราะการควบคุมเส้นทางต้องอาศัยการวัดที่ถูกต้องจากช่วงที่ 1

#### M8 — Manual Switch

**สถานะ 2026-12-16:** ส่งมอบแล้ว (PR #13 merge เข้า main): Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน, บันทึกค่าเดิมลงไฟล์และกู้ได้ทั้งในแอปและตอนเปิดแอปครั้งถัดไป, ตรวจผลจาก Routing Table จริง; ตรวจบนแอปที่ติดตั้งแล้ว ดู [M8 design](design/m8-design-th.md)

- **ผู้ใช้ได้:** เลือกได้ว่าเส้นไหนเป็นเส้นหลัก
- **กลไก:** ปรับ Interface Metric ผ่าน `SetIpInterfaceEntry` (ต้องใช้สิทธิ์ Admin)
- **ต้องออกแบบก่อนเริ่ม:**
  - Elevation Model: แยก Helper Process ที่ขอสิทธิ์ Admin เฉพาะตอนสั่งเปลี่ยน หรือรันทั้งแอปแบบ Admin (แนะนำแยก Helper เพื่อจำกัดขอบเขตสิทธิ์)
  - **Rollback:** บันทึก Metric เดิมก่อนแก้ทุกครั้ง และย้อนกลับได้ทั้งจากในแอปและเมื่อแอปปิดผิดปกติ
  - Confirmation ก่อนเปลี่ยน และแสดงผลลัพธ์จริงหลังเปลี่ยน (ตรวจจาก Routing Table ไม่ใช่เชื่อว่าคำสั่งสำเร็จ)

#### M9 — Auto Failover

**สถานะ 2026-12-16:** ส่งมอบแล้ว (PR #14 merge เข้า main): failover/failback ด้วย Firewall จริง, watchdog, UAC, Sleep/Resume และกู้หลัง kill Helper ผ่าน; **ยังไม่พิสูจน์:** ไฟดับระหว่างเขียน Metric, ถอดสาย/ISP ดับจริง, Sleep/Stop/Quit ระหว่าง Switching, adversarial IPC ข้าม process และ code signing; ค่า hysteresis เป็นค่าเริ่มต้นสำหรับทดสอบ ไม่ใช่ SLA

- **ผู้ใช้ได้:** เส้นหลักเสียแล้วสลับไปเส้นสำรองอัตโนมัติ และกลับเมื่อเส้นหลักฟื้น
- **กลไก:** ใช้ Health จากช่วงที่ 1 เป็นเงื่อนไข และสลับด้วยกลไกของ M8
- **ต้องออกแบบ:** Hysteresis (ต้องเสียหรือฟื้นต่อเนื่องระยะหนึ่งก่อนสลับ) เพื่อกันการสลับไปมา และแจ้งผู้ใช้ว่า Connection เดิมไม่ย้ายเส้น หากเส้นเดิมเสียต้องรอแอปเจ้าของ Connection เชื่อมต่อใหม่
- **แบบเสนอ:** [M9 Auto Failover design](design/m9-design-th.md) — session Helper, Health policy, Metric สองแผน, rollback และเกณฑ์ตรวจรับ; ส่งมอบแล้ว (PR #14) ดูหลักฐานและเคสที่ยังไม่พิสูจน์ในเอกสารนี้

#### M10 — Portal DNS

**สถานะ 2026-12-16:** ส่งมอบแล้ว เพิ่มระหว่างช่วงที่ 2 เพราะ Wi-Fi หอที่ต้อง login ผ่าน Captive Portal ใช้ไม่ได้เมื่อต่อ Ethernet พร้อมกัน (DNS ของสองเครือข่ายตอบ IP ต่างกัน) จึงเพิ่มกฎ NRPT เฉพาะ hostname ของ portal ต่อ Wi-Fi ที่ผู้ใช้อนุญาต: opt-in หลาย Wi-Fi/AP, Scheduled Task (SYSTEM) ทำงานหลัง boot แม้ปิดแอป, notification ใน user session, journal/recovery, ย้ายจาก hosts ชั่วคราวพร้อม rollback และถอนครบวงจรตอน uninstall; ส่งผ่าน PR #31 และ #33 (spec #15 ปิดแล้ว) ดู [design](design/portal-dns-design-th.md) และ [acceptance](acceptance/portal-dns-acceptance-th.md)

ข้อสังเกต: ฟีเจอร์นี้ขัดกับหลักการ "ช่วงที่ 1 ไม่ใช้ Admin" ในมุมกว้าง แต่ทำตาม Elevation Model ของ M8 (แยก Helper, UAC ตอนติดตั้งหรือเปลี่ยนรายการที่อนุญาต) ไม่เพิ่มสิทธิ์ Admin ให้ตัวแอปหลัก

#### M11 — Per-app Routing

**สถานะ 2026-12-16:** ยังไม่เริ่ม; ยังไม่มีเอกสารออกแบบ ควรเริ่มจาก design doc แบบ M8/M9 ก่อนเขียนโค้ด

- **ผู้ใช้ได้:** กำหนดให้แอปบางตัวออกเส้นที่เลือก เช่น เกมออก Ethernet, Browser ออก Wi-Fi
- **กลไก:** Local SOCKS5/HTTP Proxy ใน Rust ที่ Bind Outbound Connection แต่ละตัวกับ Interface ตามกฎ (ใช้ผลจาก M5)
- **ข้อจำกัด:** ใช้ได้เฉพาะแอปที่ตั้ง Proxy ได้ และหนึ่ง Connection ยังวิ่งได้เส้นเดียว (ไม่ใช่ Bonding)
- **ต้องออกแบบ:** Proxy ฟังเฉพาะ `127.0.0.1` เท่านั้น ห้ามเปิดให้เครื่องอื่นใช้

---

## 18. Backlog ปัจจุบัน

ใช้แนวทางสอน M0 แล้วเริ่มลงมือที่ M1 ตามรายการใน Section 17 ไม่ต้องสร้าง Backlog ของ Milestone ถัดไปล่วงหน้าเกินหนึ่ง Milestone เพราะผลของแต่ละ Milestone (โดยเฉพาะ M3 ที่ได้ใช้งานจริง และ M5 ที่มี Decision Gate) อาจเปลี่ยนลำดับงานที่ตามมา

ลำดับ: **M1 → M2 → M3 (Release 1) → M4 → M5 → M6 → M7 (Release 2) → M8 → M9 → M10 → M11**

**ความคืบหน้า 2026-12-16:** M1–M10 ส่งมอบแล้ว เหลือ M11

### 18.1 สิ่งที่ยังไม่ได้ทำ (2026-12-16)

| เรื่อง                                                                                  | สถานะ                       | หมายเหตุ                                                                |
| --------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------- |
| M11 Per-app Routing                                                                     | ยังไม่เริ่ม                 | ต้องเริ่มจาก design doc; Proxy ฟัง `127.0.0.1` เท่านั้น                 |
| M9: ไฟดับระหว่างเขียน Metric                                                            | ยังไม่พิสูจน์               | ดู [M9 design](design/m9-design-th.md)                                  |
| M9: ถอดสาย/ISP ดับจริง                                                                  | ยังไม่พิสูจน์               | ทดสอบด้วย Firewall แทน                                                  |
| M9: Sleep/Stop/Quit ระหว่าง Switching                                                   | ยังไม่พิสูจน์               | Sleep/Resume ขณะ Auto ผ่านแล้ว                                          |
| M9: adversarial IPC ข้าม process                                                        | ยังไม่พิสูจน์               | ผ่านเฉพาะกรณีปกติ                                                       |
| Code signing ของ Installer/Helper                                                       | ยังไม่ทำ                    | Installer ยังไม่ sign                                                   |
| M7: ทดสอบบน Windows สะอาด/VM                                                            | ผู้ใช้ตัดสินข้าม 2026-12-12 | ไม่นับว่าผ่าน                                                           |
| Portal DNS: ไฟดับกลางการเปลี่ยนกฎ, subnet ซ้ำ/route เปลี่ยนกลางทาง, notification ถูกปิด | ยังไม่ทดสอบเครื่องจริง      | ดู [Portal DNS design](design/portal-dns-design-th.md)                  |
| Portal DNS: ตัวถอน interactive Yes/No                                                   | ยังไม่ตรวจเครื่องจริง       | ตรวจแบบ silent และสำเนา `_?=` แล้ว                                      |
| Metric: ที่มาของ PersistentStore manual 10/50                                           | ยังไม่ยืนยัน                | ไม่มีผลกับการใช้งาน ดูหัวข้อข้อจำกัดใน M9 design                        |
| บทเรียน (walkthrough)                                                                   | M11 ยังไม่มี                | M1–M10 มีครบใน docs/guides/ (เขียน M6–M10 เมื่อ 2026-12-16)             |
| Future Development (Section 21)                                                         | ยังไม่ทำเกือบทั้งหมด        | SQLite, Export Logs, Speed Test, ARM64, Auto Update, Auto Restart Agent |

---

## 19. Definition of Done

### 19.1 Release 1 (M3)

**สถานะ 2026-12-16:** Release 1 ส่งมอบแล้ว (ผู้ใช้ยืนยัน M3 ใช้งานจริงครบหนึ่งสัปดาห์ 2026-12-11); หลักฐานรายข้อดู M2–M3 ใน docs/acceptance/m3-m5-acceptance-th.md และ docs/acceptance/m7-acceptance-th.md

- [x] เปิดโปรแกรมบน Windows 11 ได้ (จาก Dev Build)
- [x] ค้นหา Network Adapter ได้ถูกต้องและระบุประเภท Wi-Fi / Ethernet / Other ได้
- [x] แสดง Adapter Status, IP, Gateway และ DNS ได้
- [x] เลือก Monitor หลาย Interface ได้และจำการเลือกไว้
- [x] แสดง Download / Upload แบบ Real-time พร้อมกราฟ 5 นาที
- [x] Interface หนึ่งหลุดแล้วอีก Interface ยัง Monitor ต่อได้
- [x] ปิดโปรแกรมแล้วไม่มี Rust Process ค้าง
- [x] Rust Crash แล้ว UI แจ้งและ Restart ได้ (เทสต์ `tests/agent.test.mjs`: status เป็น unavailable และปุ่ม Restart เริ่ม Agent ใหม่)

### 19.2 Release 2 — MVP ครบ (M7)

**สถานะ 2026-12-16:** Release 2 (M7) ส่งมอบแล้วตามขอบเขตที่ผู้ใช้ยอมรับ (docs/acceptance/m6-acceptance-th.md, m7-acceptance-th.md) ข้อสุดท้ายยังไม่ติ๊กเพราะผู้ใช้ตัดสินข้ามการทดสอบบน VM; ข้อ Routing และ Administrator ใช้กับ ณ ตอน M7 เท่านั้น ช่วงที่ 2 (M8, M9, Portal DNS) เพิ่ม Elevated Helper แยกโดยตั้งใจ

- [x] ผ่านทุกข้อของ Release 1
- [x] ตรวจ Gateway, DNS และ Internet แยกกันได้
- [x] Health Check ผูกกับ Interface ตามที่ออกแบบและผ่านการทดสอบจริง (Binding Gate สอง ISP ผ่าน 18/18)
- [x] ตรวจ Captive Portal เบื้องต้นอย่างระมัดระวัง (รวม Portal หมดอายุจริง)
- [x] แสดง Latency โดยบอกชัดว่าวัดไปยังปลายทางใด
- [x] คำนวณ Packet Loss จากหลาย Probe
- [x] มี Event Log ระหว่าง Session (สูงสุด 500 รายการ)
- [x] ไม่มีการเปลี่ยน Routing / Network Configuration / Network Priority (ณ M7)
- [x] ทำงานได้โดยไม่ต้องใช้ Administrator (ณ M7)
- [ ] Build และติดตั้งบน Windows 11 x64 ที่ไม่มี Development Tool ได้ — ติดตั้งและถอดบนเครื่องพัฒนาผ่าน; VM สะอาดผู้ใช้ตัดสินข้าม 2026-12-12

---

## 20. Risks และประเด็นที่ต้องพิสูจน์

| Risk                                                        | ผลกระทบ                          | แนวทาง                                                                     | Milestone |
| ----------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- | --------- |
| Health Check วิ่งผ่าน Default Route ผิด Interface           | รายงาน Health ผิด                | Spike + Decision Gate + Fallback                                           | M5        |
| เจอ Ownership กับ `unsafe` FFI พร้อมกัน                     | ติดนานจนท้อ                      | อธิบายพื้นฐาน Rust ที่เกี่ยวข้องก่อนใช้ และห่อ `unsafe` ไว้ใน Module เดียว | M0, M2    |
| เวอร์ชันของ electron-vite / shadcn/ui / Tailwind ไม่เข้ากัน | Setup พัง เสียเวลา               | ตรวจและ Pin Version ตอนเริ่ม M1                                            | M1        |
| stdout ปน Log                                               | Protocol Parse พัง               | stdout ใช้ Protocol เท่านั้น, Log ใช้ stderr                               | M1        |
| Chunk Boundary ไม่ตรง Message                               | JSON Parse Error                 | Line Buffering และทดสอบหลาย Chunk                                          | M1        |
| Rust Process Crash                                          | Monitoring หยุด                  | ตรวจ Exit, Reject Pending Requests, แจ้ง UI, ปุ่ม Restart                  | M1        |
| Process ค้างตอนปิดแอป                                       | มี Background Process            | Graceful Shutdown + Timeout + Force Termination                            | M1        |
| Event ส่งถี่เกินไป                                          | UI หน่วง/ใช้ RAM สูง             | Sampling, Ring Buffer 5 นาที, จำกัด Render Rate                            | M3        |
| Counter Reset                                               | Traffic แสดงค่าผิด               | ตรวจ Counter Decrease / Interface Restart                                  | M3        |
| ICMP Probe ต้องใช้ Admin                                    | ขัดกับ NFR-10                    | ยืนยันพฤติกรรม `IcmpSendEcho2Ex` บนเครื่องจริง                             | M4        |
| Captive Portal Detection ผิดพลาด                            | แสดงสถานะผิด                     | ใช้หลักฐาน Redirect/Detection ไม่ใช้ HTTPS Failure อย่างเดียว              | M6        |
| Packaging Path ผิด                                          | เปิด Agent ไม่ได้ในเครื่องผู้ใช้ | ทดสอบ Dev และ Packaged Path แยกกัน                                         | M7        |
| แก้ Metric แล้วเน็ตดับทั้งเครื่อง                           | ผู้ใช้ออก Internet ไม่ได้        | บันทึกค่าเดิม + Rollback อัตโนมัติ                                         | M8        |
| สิทธิ์ Admin กว้างเกินจำเป็น                                | ความเสี่ยงด้าน Security          | แยก Elevated Helper ที่ทำได้เฉพาะคำสั่งที่กำหนด                            | M8        |
| Failover สลับไปมาถี่                                        | Connection หลุดบ่อย              | Hysteresis                                                                 | M9        |
| Local Proxy เปิดให้เครื่องอื่นใช้                           | กลายเป็น Open Proxy              | Bind เฉพาะ `127.0.0.1`                                                     | M11       |

---

## 21. Future Development — นอกแผนปัจจุบัน

| Feature               | รายละเอียด                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Windows Notifications | แจ้งเตือนเมื่อเส้นหลุดหรือ Failover (ทำบางส่วนแล้ว: เฉพาะ Portal DNS)                                               |
| System Tray           | ทำงานใน System Tray (ทำบางส่วนแล้ว: ไอคอนเฉพาะ Portal DNS ตอนปิดหน้าต่าง)                                           |
| Startup on Boot       | เปิดโปรแกรมอัตโนมัติ (ทำบางส่วนแล้ว: ตัวแจ้งเตือน Portal DNS เริ่มหลัง sign in ผ่าน HKLM Run; แอปหลักยังไม่เปิดเอง) |
| SQLite                | เก็บประวัติข้าม Session                                                                                             |
| Export Logs           | ส่งออก Session Logs                                                                                                 |
| Speed Test            | ทดสอบความเร็ว Internet                                                                                              |
| ARM64                 | รองรับ Windows on ARM                                                                                               |
| Auto Update           | อัปเดตแอปอัตโนมัติ                                                                                                  |
| Auto Restart Agent    | Restart Rust Agent อัตโนมัติเมื่อ Crash (ยังไม่ทำ: ผู้ใช้กด Restart เอง ตาม 22.1)                                   |

ไม่อยู่ในแผนเลย: Bonding และ Redundant Mode (เหตุผลใน Section 1.3)

---

## 22. ประเด็นเปิด

### 22.1 ล็อกแล้วใน v2

| ประเด็น                 | ข้อสรุป                                            |
| ----------------------- | -------------------------------------------------- |
| Windows Architecture    | x64 เท่านั้น                                       |
| Electron Tooling        | electron-vite (เวอร์ชันตรวจตอน M1)                 |
| Rust Runtime            | `std::thread` + channel ทบทวนที่ M5                |
| Rust Process Startup    | เปิดตอน App Start                                  |
| Restart Policy          | ผู้ใช้กด Restart เอง                               |
| Preferences Persistence | จำ Interface Selection ในไฟล์ Config               |
| Event Retention         | Event Log 500 รายการ, Chart 5 นาทีต่อ Interface    |
| Packaging               | Agent อยู่ใน `extraResources` ของ electron-builder |
| Auto Update             | ไม่อยู่ในแผนปัจจุบัน (Section 21)                  |

### 22.2 ตัดสินแล้วระหว่างพัฒนา M1–M9 (ย้ายจากประเด็นเปิด 2026-12-16)

| ประเด็น                                     | ข้อสรุป                                                                                         | ที่มา                                        |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------- |
| เวอร์ชันของ Stack ทั้งชุดที่เข้ากันได้ (M1) | Pin ไว้ใน package.json และ lockfile                                                             | M1                                           |
| Interface Identity (M2)                     | ใช้ GUID ของ interface; ทดสอบ Disable/Enable กับ adapter จริงผ่าน                               | docs/guides/m2-walkthrough-th.md             |
| DNS Probe (M4)                              | ส่ง UDP Query เองผ่าน socket ที่ bind กับการ์ด ไม่ใช้ Crate                                     | docs/guides/m4-walkthrough-th.md             |
| ICMP Probe ไม่ต้องใช้ Admin (M4)            | ไม่ต้องใช้ Admin (`IcmpSendEcho2Ex` ใส่ source address)                                         | docs/guides/m4-walkthrough-th.md             |
| Interface Binding (M5)                      | ทำได้: Source Bind + `IP_UNICAST_IF` + ตรวจ route; Gate สอง ISP ผ่าน 18/18                      | docs/acceptance/m3-m5-acceptance-th.md       |
| Internet Probe Endpoint (M5)                | HTTPS ไป `api.ipify.org` ผ่านการ์ดที่ผูก; ไม่ทำ Custom Endpoint                                 | docs/guides/m5-walkthrough-th.md             |
| Latency บน Dashboard (M5)                   | แสดง Gateway latency และ HTTPS latency แยกกัน                                                   | docs/guides/m4, m5                           |
| `std::thread` หรือ Tokio (M5)               | ใช้ `std::thread` + channel ต่อ; Cargo.toml ไม่มี Tokio                                         | rust/*/Cargo.toml                            |
| Packet Loss Window (M6)                     | ICMP ไป Gateway ต่อการ์ด หน้าต่าง 120 วินาที ขั้นต่ำ 10 สูงสุด 24 probe                         | docs/acceptance/m6-acceptance-th.md          |
| Captive Portal Detection (M6)               | ตรวจจาก HTTP/เนื้อหาที่คาดหวัง; Timeout, DNS error, body ไม่ตรง ถือเป็น Unknown ไม่ฟันธง        | docs/acceptance/m6-acceptance-th.md          |
| Elevation Model ช่วงที่ 2 (M8)              | Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน ไม่ใช้ Windows Service; M9 Helper อยู่เฉพาะ Auto session | docs/design/m8-design-th.md, m9-design-th.md |

### 22.3 ประเด็นเปิดที่เหลือ

- M11: รูปแบบ Local Proxy (SOCKS5/HTTP), กฎต่อแอป และวิธีรับมือแอปที่ตั้ง Proxy ไม่ได้ ตัดสินตอนเขียน design doc ของ M11
  ---|---|
  | เวอร์ชันของ Stack ทั้งชุดที่เข้ากันได้ | M1 |
  | Interface Identity: GUID คงที่จริงหรือไม่ และกรณี GUID เปลี่ยน | M2 |
  | DNS Probe: เขียน Query เอง หรือใช้ Crate | M4 |
  | ICMP Probe ไม่ต้องใช้ Admin จริงหรือไม่ | M4 |
  | Interface Binding ทำได้หรือต้อง Fallback | M5 |
  | Internet Probe Endpoint และ Custom Endpoint | M5 |
  | Latency ที่แสดงบน Dashboard (Gateway / Internet / ทั้งคู่) | M5 |
  | `std::thread` หรือ Tokio | M5 |
  | Packet Loss Window, จำนวน Probe, Timeout | M6 |
  | Captive Portal Detection Endpoint และกรณี Endpoint ใช้ไม่ได้ | M6 |
  | Elevation Model ของช่วงที่ 2 | M8 |

---

## 23. แนวทางการตัดสินใจระหว่างพัฒนา

### หลักการใช้ Gate โดยไม่ขวางความคืบหน้า (ยืนยัน 2026-12-04)

บทเรียนจาก M5: การเคร่งกับ Gate จนกันงานส่วนที่เดินต่อได้ไปด้วย ทำให้แอปหยุดพัฒนาเกินความจำเป็น ก่อนบอกว่าต้องรอ Gate ให้ระบุว่าหลักฐานที่ขาดนั้นกั้นความสามารถส่วนไหนจริง และแยกส่วนที่พัฒนา ทดสอบ หรือส่งมอบได้อย่างถูกต้องออกมาทำต่อ

- Gate ใช้จำกัดสิ่งที่ยังพิสูจน์ไม่ได้ และขอบเขตของผลที่แอปกล่าวอ้าง ไม่ใช้หยุดทั้ง Milestone โดยอัตโนมัติ
- อุปกรณ์ไม่ครบหรือยังไม่ได้ทดสอบให้เป็น `Pending`; อย่าตีความเป็น `Failed` หรือสรุปว่าเทคนิคทำไม่ได้
- พัฒนาและส่งมอบขอบเขตที่รองรับได้ พร้อมแสดงสถานะ/ข้อจำกัดตามจริง และเก็บ Acceptance Checks ที่ค้างไว้โดยไม่ทำเครื่องหมายว่าผ่าน
- ตัวอย่าง M5: ส่ง Internet Health บน Default Route ให้ใช้ในแอปก่อน ส่วนการตรวจแยกทุก Interface รอ Dual-ISP Binding Gate

### หลักการอื่น

- รักษาข้อสรุปใน Section 2 และ 22.1 ไว้ เว้นแต่พบเหตุผลทางเทคนิคที่หนักแน่น
- เมื่อตัดสินใจประเด็นใน 22.2 แล้ว ให้ย้ายไป 22.1 พร้อมเหตุผล
- อย่าขยาย Scope ของ Milestone ปัจจุบันโดยไม่ได้ตัดสินใจ ถ้าอยากได้ฟีเจอร์เพิ่มให้จดไว้ทบทวนหลัง Release
- อย่าเลือก Library หรือ Architecture เพิ่มโดยไม่มีเหตุผลจาก Requirement
- ทุก Milestone ต้องมี Definition of Done ที่ทดสอบได้จริง
- ทุก Network Health Result ต้องมีความหมายชัดเจนและไม่กล่าวอ้างเกินข้อมูลที่ตรวจได้
- ให้ความสำคัญกับความถูกต้องของ Interface Binding มากกว่าการทำ Dashboard ให้สวย
- เรียนเมื่อ Milestone ต้องใช้ ไม่เรียนล่วงหน้าเพราะ "น่าจะได้ใช้"

---

## 24. Prompt สำหรับส่งให้ Claude ช่วยในแต่ละ Milestone

> คุณคือ Senior Software Architect และ Senior Windows Systems Engineer ช่วยฉันทำ Milestone **[ใส่ M ที่กำลังทำ]** ของโปรเจกต์ TwinEther ตามเอกสาร Project Brief v2 นี้
>
> สิ่งที่ต้องทำ:
>
> 1. อ่าน Section 17 ของ Milestone นี้ และ Section ที่อ้างถึง
> 2. อธิบายสิ่งที่ต้องเรียนใน Milestone นี้เท่าที่จำเป็น โดยผูกกับงานจริง ไม่สอนเกิน
> 3. ช่วยแตกงานเป็นขั้นตอนย่อยที่ทดสอบได้ทีละขั้น
> 4. ถ้า Milestone นี้มีประเด็นเปิดใน Section 22.2 ให้เสนอทางเลือกพร้อมเหตุผล และให้ฉันเป็นคนตัดสินใจ
> 5. ระบุเรื่องที่ต้องพิสูจน์บน Windows จริงอย่างตรงไปตรงมา ห้ามสรุปว่าใช้งานได้หากยังไม่มีหลักฐาน
>
> ข้อจำกัดที่ต้องรักษา:
>
> - Windows 11 x64
> - Electron + electron-vite + React + TypeScript + shadcn/ui + Lucide + Rust
> - การสื่อสาร Electron–Rust ใช้ Child Process + stdin/stdout + JSONL
> - แอปนำ เรียนรู้เท่าที่จำเป็น
> - ช่วงที่ 1 (M0–M7) เป็น Read-only ไม่แก้ Routing และไม่ใช้ Admin
> - ไม่มี Database และ Cloud Backend; History เก็บเฉพาะ Session
> - ไม่ทำ Bonding / Redundant Mode

---

**End of Document**
