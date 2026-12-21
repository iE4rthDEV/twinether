# Handoff: twinether
Updated: 2026-12-22 01:07 +07:00

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M11 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- Metric investigation (สรุป 2026-12-16): manual 10/50 เป็นค่า runtime; M9 test ถึง 12:53 วันที่ 12 ธ.ค. คืนค่าถูกต้อง แล้ว reboot 21:40 Windows รีเซ็ตเป็น automatic 45/25 (registry Tcpip/Nsi ไม่มี InterfaceMetric/EnableAutoMetric); Helper ใช้ SetIpInterfaceEntry แก้เฉพาะ runtime ไม่แตะ PersistentStore จึงไม่ใช่บั๊ก; PersistentStore ยังรายงาน manual 10/50 แต่ไม่ถูกใช้ตอน boot (ยังไม่ยืนยัน: ใครเขียนและเมื่อไหร่ ต้อง reboot หรือเปลี่ยนค่าทดสอบ ซึ่งต้องขออนุญาตรายรอบและถามก่อน UAC); ผล: Wi-Fi ยังเป็นเส้นหลัก (55 < 75) แต่มาจาก automatic; ไม่ได้เปลี่ยน metric ระหว่างตรวจ; todo: ระบุใน m9-design ว่า baseline ที่คืนคือค่า runtime
- Wi-Fi หอ: ย้ายรายการ hosts ทดลองไปใช้ NRPT และยืนยันล็อกอินจริงแล้ว; Windows ใช้ route ปกติผ่าน Wi-Fi
- สำคัญ UAC (ผู้ใช้สั่ง 2026-12-12): ก่อนเปิดทุกหน้าต่างต้องถาม "พร้อมกดไหม" บอกขั้นตอน/YesหรือNo/เวลารอให้ชัด และรอคำตอบว่าพร้อมก่อนเปิด รวม installer และ fixture; ไม่เปิดต่อจาก progress update ทันที; กติกาอยู่ใน AGENTS.md โดย CLAUDE.md import ไฟล์นั้น
- M9 ผู้ใช้อนุมัติครบ 3 ข้อและสั่งทำ (2026-12-12): Helper ถือ Admin เฉพาะ Auto session/UAC ตอนเปิด; protected install path (เลือก NSIS per-machine ทั้งชุดใน Program Files); stop/owner หายคืน baseline ยกเว้น external conflict ไม่ทับ; ไม่ใช่อนุญาตทดสอบ Metric/Firewall รายรอบ
- M8 scope (ผู้ใช้ตัดสิน 2026-12-12): Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน (แอปหลักไม่ใช้ Admin); Rollback = บันทึก metric เดิมลงไฟล์ก่อนแก้ + กู้ตอนเปิดแอปครั้งต่อไป + ปุ่มคืนค่าในแอป (ไม่ใช้ Windows Service); รอบแรกสลับเส้นหลักด้วยมือ + confirm + ตรวจจาก Routing Table จริง + Rollback ไม่รวม M9 Auto Failover/M11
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
- พัฒนาแบบแอปนำ/เรียนจากโค้ดจริง ไม่บังคับ Rust Book/rustlings ก่อน; roadmap M0–M11, Release1=M3/Release2=M7, Windows x64, ช่วง M0–M7 read-only ไม่ต้อง Admin; ไม่ทำ bonding/redundant ที่ต้องมี server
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
- 2026-12-22 เกลา AGENTS.md, README.md, docs/README.md, docs/agents/domain.md และ docs/project-brief-th-v2.md โดยคงความหมาย ข้อกำหนดด้านความปลอดภัย คำสั่ง พาธ และตัวอย่างโค้ด ตรวจ diff ครบตามเงื่อนไข [PR #51](https://github.com/iE4rthDEV/twinether/pull/51) merge เข้า main แล้ว (85d9538)
- 2026-12-16 ตรวจ Metric Wi-Fi/Ethernet: manual 10/50 เป็นค่า runtime, Windows รีเซ็ตเป็น automatic 45/25 หลัง reboot ไม่ใช่บั๊ก Helper; PR #35 merge เข้า main (บันทึกใน m9-design-th.md); ที่มาของ PersistentStore 10/50 ยังไม่ยืนยัน
- 2026-12-16 เคลียร์ issue Portal DNS: ปิด #15, #23, #25-#30 พร้อม decision comment (ผลตรวจ ACL ใน #26); ลบ prototype ที่ไม่ได้ใช้ (portal-dns-policy/reconcile/transaction + เทส); commit 37597c8 อัปเดต design doc บน develop (ยังไม่ push); issue เปิดค้าง 0
- 2026-12-16 Portal DNS #17–#21 เสร็จและ merge PR #33 เข้า main (647f16e); Node 115, Helper 31, Agent 10, Probe 18, UI และตรวจเครื่องจริงผ่าน ดู docs/acceptance/portal-dns-acceptance-th.md; ตัวถอน interactive Yes/No ยังไม่ได้ตรวจเครื่องจริง
- 2026-12-13 วินิจฉัย Portal DNS และจัดทำ spec #15/tickets #16–#21; จัด docs และ agent instructions รวมใน PR #22 ที่ merge แล้ว; ปรับ GitHub credential เป็น iE4rthDEV
- 2026-12-13 จัด docs เป็น guides/acceptance/design และเพิ่มสารบัญ; แก้ลิงก์และตรวจ Markdown links ในเครื่องผ่าน 23 รายการ; local reports/screenshots อยู่ตำแหน่งเดิม
- 2026-12-13 ปรับ AGENTS.md: เพิ่มภาพรวม โครงสร้าง คำสั่งและแนวทางเฉพาะ TwinEther; ตรวจ path/scripts และ Prettier ผ่าน
- 2026-12-13 M9 Auto Failover: PR #14 merge เข้า main แล้ว (a6a340e); failover/failback, watchdog, UAC, Sleep/Resume และกู้หลัง kill Helper ผ่าน เคสที่ยังไม่ทดสอบอยู่ใน docs/design/m9-design-th.md
- 2026-12-12 M8 Manual Switch: Helper + ต่อแอป + ทดสอบ Admin/แอปติดตั้งจริง (กด Yes/No) + แก้บั๊ก UAC cancel; PR #11, #12, #13 merge เข้า main แล้ว (0db4c9d)
- 2026-12-12 M8 Spike + design doc: พิสูจน์สลับเส้น/Rollback/กู้หลังถูกฆ่า/โหลดหนักบนเครื่องจริง และแก้บั๊ก rollback state; PR #11 merge เข้า main แล้ว (6f3e290)
- 2026-12-12 ปิดข้อค้างสุดท้ายของ M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery หลัง Login ผ่าน; PR #10 merge เข้า main แล้ว
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ครบ; ตัด overnight soak: ปิด M3/Release 1 ในเอกสาร; PR #7 (https://github.com/iE4rthDEV/twinether/pull/7) merge แล้ว พร้อม CLAUDE.md (ไม่ใส่ Generated with Claude Code ใน PR, ไม่ใส่ Co-Authored-By ใน commit)
- 2026-12-11 ปิดรอบ M6: Packet Loss/Captive Portal/Event Log ส่งขึ้น develop และ PR #6 merge เข้า main แล้ว (https://github.com/iE4rthDEV/twinether/pull/6); Node57/Rust30, lint/typecheck/build/package, controlled TCP/UI/axe และ Ethernet+Wi-Fi live ผ่าน; ข้อค้างจริงอยู่ใน การตัดสินใจ
