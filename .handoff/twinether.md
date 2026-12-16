# Handoff: twinether
Updated: 2569-12-16 19:04 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
ถอน Portal DNS และตรวจการกู้คืนครบวงจรตามตั๋ว #21

## ขั้นต่อไป
1. ตรวจสถานะ Git และส่งมอบงาน Portal DNS ตามขั้นตอนที่ผู้ใช้เลือก

## สถานะ
- ตั๋ว #21 ตรวจเครื่องจริงผ่าน uninstall แบบเก็บค่าและ purge ผ่าน Helper พร้อมคืนโปรไฟล์, Sleep/Resume และ Restart โดย Wi-Fi กลับมาแล้วกฎสร้างคืนเอง; Chrome เปิด Portal ได้ขณะเปิด Secure DNS แบบค่าเริ่มต้นระบบ
- ซิงก์ origin/main เข้า develop ที่ 5130678 แล้ว การตรวจเครื่องจริงยืนยัน Ethernet และ Wi-Fi ขึ้นพร้อมกันและ resolve ผ่าน Wi-Fi, AP/DNS mismatch ถอดกฎแล้วกู้คืนได้, งาน SYSTEM กลับมาหลังสั่งหยุด และตัวถอนจริงหยุดเมื่อ Helper หาย
- Chrome เปิด Secure DNS โดยใช้ค่าเริ่มต้นระบบปฏิบัติการตามหน้าตั้งค่าที่ผู้ใช้ยืนยัน ผลเครื่องจริงและข้อจำกัดอยู่ใน docs/acceptance/portal-dns-acceptance-th.md
- IP ภายในจากผลตรวจจริงในเอกสาร M8 และ Portal DNS ถูกแทนด้วย IP ตัวอย่างสำหรับเอกสารแล้ว
- ย้าย hosts บน Windows จริงผ่านและผู้ใช้ยืนยันล็อกอินใหม่; commit b4be208 และปิดตั๋วแล้ว; เหลือโปรไฟล์ Portal DNS ทำงานหนึ่งรายการ ไม่มีบรรทัดทดลองหรือ route ชั่วคราว
- Hosts migration: Node 115, Rust Helper 31 / Agent 10 / Probe 18, UI M6/M8/M9, lint/typecheck และ Windows installer build ผ่าน; มีเทสต์ rollback เมื่อ DNS ไม่ผ่านและเมื่อไฟล์ถูกแก้จากภายนอก
- Notification/recovery: commit a2d2491 และปิดตั๋วแล้ว; Node 112, Rust Helper 31, UI M6/M8/M9, lint/typecheck, installer build และ packaged toast request ขณะไม่มีหน้าต่างผ่าน; click event จำลองเปิดหน้าที่มีประวัติปัญหา AP จริง; cleanup ผ่าน; ไม่มีการยืนยันว่าผู้ใช้เห็น toast
- รองรับหลาย Wi-Fi และ AP: commit aeeb932 และปิดตั๋วแล้ว; Node 111, Rust Helper 31, typecheck, lint, mock หลายเครือข่าย/AP/route/conflict และ UI M6/M8/M9 ผ่าน; package เครื่องจริงผ่านเพิ่ม/แก้/ลบสองโปรไฟล์, ถอด/สร้างกลับเมื่อเปลี่ยนรายการ AP, scheduled SYSTEM และ cleanup โดยกรณีสองการ์ดพร้อมกันตรวจด้วยเทสต์จำลอง
- Portal DNS สำหรับ Wi-Fi หนึ่งเครือข่ายผ่านเทสต์และปิดตั๋วแล้ว; [PR #31](https://github.com/iE4rthDEV/twinether/pull/31) merge เข้า main แล้วที่ a6fdd30
- Reboot จริงผ่าน: เมื่อ Wi-Fi ยัง disconnected งาน SYSTEM รันหลัง boot และถอดกฎ; ต่อ Wi-Fi เดิมกลับแล้วสร้าง effective NRPT คืนเองโดย TwinEther ปิดอยู่; cleanup ยืนยันไม่เหลือ rule/task/journal/profile; บันทึกผลและปิดตั๋ว Wi-Fi แรกแล้ว
- เครื่องจริงผ่าน installer, effective NRPT, scheduled SYSTEM, disable/cleanup และหน้าแอปผ่าน IPC ที่ commit 5da8d9b; build cf18ffa เติม SystemDrive/ProgramData และผ่านทดสอบเครื่องจริงรวม reboot
- Helper อ่าน Wi-Fi/DHCP/route จริงผ่าน; commit 814add8 ต่อ NRPT/journal, SYSTEM task, IPC/UI และ installer cleanup แล้ว; Node 111, Rust Helper 31, Probe 17, Agent 10, lint/typecheck, UI M6/M8/M9 และ Task Scheduler validate-only ผ่าน
- Wayfinder ปิดตั๋ว ownership และ NRPT conflict แล้ว; ยืนยันว่าผล DNS ตรงกันไม่ใช่หลักฐานเจ้าของกฎ และ Group Policy บน Windows จริงยังไม่ยืนยัน; ตั๋ว journal/recovery และย้าย hosts ไม่มีตัวขวางแล้ว

## การตัดสินใจ
- Metric investigation 2026-12-13: ActiveStore Wi-Fi automatic 45/Ethernet automatic 25 แต่ PersistentStore ของ interfaces เดียวกันรายงาน manual 10/50; M9 log ระบุ automatic 45/25 ตั้งแต่ 12 ธ.ค. 23:55 ก่อนปิดเครื่อง 13 ธ.ค. 01:08 จึงยังระบุผู้เปลี่ยนหรือเวลาหายแน่นอนไม่ได้; M8 เคยพบ Disable/Enable ล้างค่า runtime และ Helper ใช้ SetIpInterfaceEntry; ไม่ได้เปลี่ยน metric ระหว่างตรวจ
- Portal DNS: ปิดตั๋ว Wi-Fi เครือข่ายแรกแล้ว; spec #15 และงานใบถัดไปยังเปิด; โค้ดต้นแบบกับเทสเดิมยังไม่ commit
- Wi-Fi หอ: ย้ายรายการ hosts ทดลองไปใช้ NRPT และยืนยันล็อกอินจริงแล้ว; Windows ใช้ route ปกติผ่าน Wi-Fi
- สำคัญ UAC (ผู้ใช้สั่ง 2026-12-12): ก่อนเปิดทุกหน้าต่างต้องถาม "พร้อมกดไหม" บอกขั้นตอน/YesหรือNo/เวลารอให้ชัด และรอคำตอบว่าพร้อมก่อนเปิด รวม installer และ fixture; ไม่เปิดต่อจาก progress update ทันที; กติกาอยู่ใน AGENTS.md โดย CLAUDE.md import ไฟล์นั้น
- M9 ผู้ใช้อนุมัติครบ 3 ข้อและสั่งทำ (2026-12-12): Helper ถือ Admin เฉพาะ Auto session/UAC ตอนเปิด; protected install path (เลือก NSIS per-machine ทั้งชุดใน Program Files); stop/owner หายคืน baseline ยกเว้น external conflict ไม่ทับ; ไม่ใช่อนุญาตทดสอบ Metric/Firewall รายรอบ
- M8 scope (ผู้ใช้ตัดสิน 2026-12-12): Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน (แอปหลักไม่ใช้ Admin); Rollback = บันทึก metric เดิมลงไฟล์ก่อนแก้ + กู้ตอนเปิดแอปครั้งต่อไป + ปุ่มคืนค่าในแอป (ไม่ใช้ Windows Service); รอบแรกสลับเส้นหลักด้วยมือ + confirm + ตรวจจาก Routing Table จริง + Rollback ไม่รวม M9 Auto Failover/M10
- ปิดรอบส่งมอบ M7 ตามผู้ใช้ 2026-12-12: ยอมรับว่าไม่ทดสอบบน VM/เครื่องสะอาด (ใช้ติดตั้งเครื่องนี้+ตัด PATH แทน เพราะใช้คนเดียว); ข้อค้างเดียวยังเป็น Portal expiry จริง; ติ๊กใน brief เฉพาะ 3 ข้อที่ทำจริง
- ปิดรอบส่งมอบ M6 ตามผู้ใช้ 2026-12-11; ข้อค้างจริงเหลือข้อเดียว: natural Wi-Fi Portal expiry (ผู้ใช้จะแจ้งทันทีเมื่อ session หมดอายุ) ตาม docs/acceptance/m6-acceptance-th.md
- M6 Packet Loss: Gateway ICMP window120s/min10/cap24, stale>15s Unknown; IPC/local error ไม่ใช่ failed packet; reset ตาม Session/Source/Gateway/Traffic Offline แม้ Discovery ยังเก่า
- M6 Portal: bound DNS/HTTP www.msftconnecttest.com/connecttest.txt; exact200 body→not_detected, Redirect/511→login_required, failure/timeout/unexpected→unknown; ไม่ตาม Redirect/ไม่ Login/ไม่ส่ง Location เข้า IPC; worker2+queue4 แยกHTTPS
- Event Log baseline ใช้ sessionStartedAt หลัง Start ACK ไม่ใช้เวลาเริ่ม React effect เพื่อไม่ทิ้งผล probe แรกที่ตอบเร็ว
- Gate จำกัดความสามารถที่ยังพิสูจน์ไม่ได้ ไม่หยุดทั้ง Milestone; หลักฐาน Gate ดู docs/acceptance/m3-m5-acceptance-th.md
- Internet Health ใช้ Endpoint เดิม IPv4; ไม่เพิ่ม Custom Endpoint/Speed Test/Failover หรือ Tokio โดยไม่มีความจำเป็น
- ความถูกต้องของ Probe: shared network-probe, Source Bind + IP_UNICAST_IF, DNS/Route จำกัดตาม Interface, TLS ตรวจ Certificate/Hostname และ HTTP body; ไม่ retry แบบ Unbound; Session/Route/Source เปลี่ยนต้องไม่รับผลเก่า
- Rust ใช้ std::thread + bounded queues แยก Traffic/local/Internet; IPC รับ GUID และอ่าน IP/ปลายทางจาก Windows; IP_UNICAST_IF setter ใช้ Network Byte Order แต่ readback เป็น Host Byte Order
- Gateway/DNS/Internet เริ่มและหยุดตาม Monitoring เฉพาะการ์ดที่เลือก; Discovery refresh 15s, Gateway 5s, DNS 10s; navigation/Theme ต้องไม่ remount หรือตัด session/history
- Summary UX: นับ connected จริง; selected offline จึงเพิ่มตัวหารพร้อมคำอธิบาย; offline ไม่ติ๊กไม่นับ ส่วน traffic รวมเฉพาะ live finite/nonnegative, 0 เป็นค่าจริง, partial มี caption และไม่มี live จึงแสดง —
- UX: Health Bento เหนือกราฟ, sidebar แคบ/เมนูแยก section, shadcn+Radix Tooltip/Lucide, Motion รองรับ Reduce Motion; Light/Dark สวิตช์เดียว เริ่มตาม Windows แล้วจำค่าใน localStorage
- Font ออฟไลน์: Noto Sans Thai Looped 400/500/600/700 และ Plus Jakarta Sans Variable; renderer assetsInlineLimit=0 ตาม CSP; ศัพท์ Network คงอังกฤษและอธิบายรอบ ๆ เป็นไทย
- พัฒนาแบบแอปนำ/เรียนจากโค้ดจริง ไม่บังคับ Rust Book/rustlings ก่อน; roadmap M0–M10, Release1=M3/Release2=M7, Windows x64, ช่วง M0–M7 read-only ไม่ต้อง Admin; ไม่ทำ bonding/redundant ที่ต้องมี server
- เมื่อพบบั๊กให้ bug-triage ประเมินก่อนแก้; ถ้าจะแก้ไฟล์สำคัญหรือไฟล์นอกโปรเจกต์ต้องแจ้งผู้ใช้; ทดสอบ Firewall/Metric ต้องขออนุญาตเป็นรายครั้งและคืนค่าทุกครั้ง
- Git: ใช้ global identity iE4rthDEV; ทำงานบน develop แล้ว PR เข้า main; PR title อังกฤษแบบ Conventional Commit, body ไทย/ศัพท์เทคนิคอังกฤษ สรุปสั้น + Changes/Validation/Remaining validation ตามขนาดงาน; screenshots เก็บ local docs/screenshots/ ไม่ rewrite main เดิม
- Lore นี้ track ใน repo ตามผู้ใช้ ใช้ path สัมพัทธ์; รวม/ตัดข้อซ้ำหรือประวัติเก่าที่ไม่กระทบงานได้; GNU runner ใช้ scripts/dlltool-lld.rs + Rust bundled lld-link (ต้องมี LIBRARY จาก -D) ไม่แก้ PATH/toolchain ถาวร

## คำสั่งที่ใช้บ่อย
- M9: npm run test:auto-ui; node --test tests/auto-failover.test.mjs tests/auto-service.test.mjs tests/probe-scheduler.test.mjs; scripts/verify-m9-session.mjs เปลี่ยน Metric จริงต้องขออนุญาตก่อนทุกครั้ง
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/acceptance/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- M8: `npm run build:helper` (build + hash), `npm run test:helper` (22), `npm run test:route-ui` (UI mock); คลิกจริง `node scripts/verify-m8-app-click.mjs "C:/Users/iE4rthS/AppData/Local/Programs/twinether" decline|accept` (เปลี่ยน Metric จริง ต้องขออนุญาตก่อนทุกครั้ง); อ่านสถานะ `...\resources\metric-helper.exe status`
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/win-unpacked/TwinEther.exe; installer M9: dist/twinether-0.1.0-setup.exe (per-machine)
- หลักฐาน M6: docs/acceptance/m6-acceptance-th.md; ภาพ local docs/screenshots/m6-diagnostics-*.png
- เอกสาร UX/UI: docs/design/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-13 วินิจฉัย Portal DNS และจัดทำ spec #15/tickets #16–#21; จัด docs และ agent instructions รวมใน PR #22 ที่ merge แล้ว; ปรับ GitHub credential เป็น iE4rthDEV
- 2026-12-13 จัด docs เป็น guides/acceptance/design และเพิ่มสารบัญ; แก้ลิงก์และตรวจ Markdown links ในเครื่องผ่าน 23 รายการ; local reports/screenshots อยู่ตำแหน่งเดิม
- 2026-12-13 ปรับ AGENTS.md: เพิ่มภาพรวม โครงสร้าง คำสั่งและแนวทางเฉพาะ TwinEther; ตรวจ path/scripts และ Prettier ผ่าน
- 2026-12-13 M9 Auto Failover: PR #14 merge เข้า main แล้ว (a6a340e); failover/failback, watchdog, UAC, Sleep/Resume และกู้หลัง kill Helper ผ่าน เคสที่ยังไม่ทดสอบอยู่ใน docs/design/m9-design-th.md
- 2026-12-12 M8 Manual Switch: Helper + ต่อแอป + ทดสอบ Admin/แอปติดตั้งจริง (กด Yes/No) + แก้บั๊ก UAC cancel; PR #11, #12, #13 merge เข้า main แล้ว (0db4c9d)
- 2026-12-12 M8 Spike + design doc: พิสูจน์สลับเส้น/Rollback/กู้หลังถูกฆ่า/โหลดหนักบนเครื่องจริง และแก้บั๊ก rollback state; PR #11 merge เข้า main แล้ว (6f3e290)
- 2026-12-12 ปิดข้อค้างสุดท้ายของ M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery หลัง Login ผ่าน; PR #10 merge เข้า main แล้ว
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ครบ; ตัด overnight soak: ปิด M3/Release 1 ในเอกสาร; PR #7 (https://github.com/iE4rthDEV/twinether/pull/7) merge แล้ว พร้อม CLAUDE.md (ไม่ใส่ Generated with Claude Code ใน PR, ไม่ใส่ Co-Authored-By ใน commit)
- 2026-12-11 ปิดรอบ M6: Packet Loss/Captive Portal/Event Log ส่งขึ้น develop และ PR #6 merge เข้า main แล้ว (https://github.com/iE4rthDEV/twinether/pull/6); Node57/Rust30, lint/typecheck/build/package, controlled TCP/UI/axe และ Ethernet+Wi-Fi live ผ่าน; ข้อค้างจริงอยู่ใน การตัดสินใจ
- 2026-12-02–08 M0–M5: พัฒนา monitoring/health, per-interface probes, walkthrough และตรวจสอง ISP; หลักฐานอยู่ใน docs/acceptance/m3-m5-acceptance-th.md
