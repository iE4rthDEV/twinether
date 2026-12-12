# Handoff: twinether
Updated: 2026-12-12 11:00 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- M8 scope (ผู้ใช้ตัดสิน 2026-12-12): Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน (แอปหลักไม่ใช้ Admin); Rollback = บันทึก metric เดิมลงไฟล์ก่อนแก้ + กู้ตอนเปิดแอปครั้งต่อไป + ปุ่มคืนค่าในแอป (ไม่ใช้ Windows Service); รอบแรกสลับเส้นหลักด้วยมือ + confirm + ตรวจจาก Routing Table จริง + Rollback ไม่รวม M9 Auto Failover/M10
- ปิดรอบส่งมอบ M7 ตามผู้ใช้ 2026-12-12: ยอมรับว่าไม่ทดสอบบน VM/เครื่องสะอาด (ใช้ติดตั้งเครื่องนี้+ตัด PATH แทน เพราะใช้คนเดียว); ข้อค้างเดียวยังเป็น Portal expiry จริง; ติ๊กใน brief เฉพาะ 3 ข้อที่ทำจริง
- ปิดรอบส่งมอบ M6 ตามผู้ใช้ 2026-12-11; ข้อค้างจริงเหลือข้อเดียว: natural Wi-Fi Portal expiry (ผู้ใช้จะแจ้งทันทีเมื่อ session หมดอายุ) ตาม docs/m6-acceptance-th.md
- M6 Packet Loss: Gateway ICMP window120s/min10/cap24, stale>15s Unknown; IPC/local error ไม่ใช่ failed packet; reset ตาม Session/Source/Gateway/Traffic Offline แม้ Discovery ยังเก่า
- M6 Portal: bound DNS/HTTP www.msftconnecttest.com/connecttest.txt; exact200 body→not_detected, Redirect/511→login_required, failure/timeout/unexpected→unknown; ไม่ตาม Redirect/ไม่ Login/ไม่ส่ง Location เข้า IPC; worker2+queue4 แยกHTTPS
- Event Log baseline ใช้ sessionStartedAt หลัง Start ACK ไม่ใช้เวลาเริ่ม React effect เพื่อไม่ทิ้งผล probe แรกที่ตอบเร็ว
- Gate จำกัดความสามารถที่ยังพิสูจน์ไม่ได้ ไม่หยุดทั้ง Milestone; หลักฐาน Gate ดู docs/m3-m5-acceptance-th.md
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

## เป้าหมาย
M6/M7 ปิดครบไม่มีข้อค้าง; M8 อยู่ช่วงออกแบบ: Spike + design doc + การตัดสินประเด็นเปิด merge เข้า main แล้ว (PR #11 6f3e290, PR #12 d23dcb1; develop ff ตรง main) Helper exe สร้างแล้ว (rust/metric-helper, protocol = arg + last-result.json) ผ่านเทส Admin จริง ยังไม่ commit; ต่อกับแอปแล้ว (main route-control.ts + IPC + UI หน้าการ์ดเครือข่าย, เทส mock ผ่าน) E2E จริงผ่าน 2026-12-12 (RouteControl ตัวจริง→PowerShell RunAs→Helper: switch/ปฏิเสธซ้ำขณะค้าง/restore คืนค่าเดิมครบ) build:win ผ่าน+ติดตั้งแล้ว (แอปค้างติดตั้งใน %LOCALAPPDATA%\Programs\twinether) และคลิกจริงผ่านแอปที่ติดตั้งผ่าน (scripts/verify-m8-app-click.mjs accept: ตั้ง→ป้ายย้าย→คืนค่า→กลับ 20/100); "ปฏิเสธ UAC" จริงผ่านแล้วหลังแก้บั๊ก (triage แล้ว: Start-Process ซ่อนรหัส Win32 → เปลี่ยนเป็น Process.Start + เดิน exception chain, เพิ่ม UAC_TIMEOUT, เทสรวม 19 ข้อ/npm test 76); ติดตั้งตัวที่แก้แล้วใน %LOCALAPPDATA%\Programs\twinether; รัน `accept` ซ้ำหลังแก้แล้วผ่าน (exit code ผ่าน Process.Start ถูกต้อง, ตั้ง→คืนค่ากลับ 20/100)

## ขั้นต่อไป
1. M8: ตัดสินประเด็นเปิดแล้วโดยพี่ตามที่ผู้ใช้มอบ (docs/m8-design-th.md "ประเด็นที่ตัดสินแล้ว", merge แล้ว): ยกเฉพาะเส้นที่ไม่ได้เลือกให้ห่าง ≥50 ไม่ลด/ไม่แตะเส้นที่เลือก, เฉพาะ Physical+default route+Connected, ไม่ทำ nonce รอบแรก แต่ state ใน %ProgramData% ACL Admin-only และรับ GUID อย่างเดียว, ยอมรับความเสี่ยง Helper ใน per-user install; Helper ทำแล้ว (`npm run test:helper` 22 ผ่าน; Admin จริงผ่านทั้ง squat/junction/switch/restore/ฆ่ากลางทาง/state เสีย); ต่อแอปแล้ว (รายละเอียด docs/m8-design-th.md "การต่อเข้ากับแอป"): `src/main/route-control.ts` (status ไม่ยกสิทธิ์, set-primary/restore ผ่าน PowerShell RunAs, อ่านสถานะจริงซ้ำเสมอ, ตรวจ SHA-256), IPC 3 ช่อง, UI ปุ่ม+แผงยืนยัน+กู้ state ค้าง; เทส `npm test` 72 ผ่าน (รวม route-control 15), `node scripts/verify-m8-ui.mjs` (`npm run test:route-ui`) ผ่าน, verify-m6-ui ผ่านเหมือนเดิม; ต่อไป: commit/PR (ทดสอบที่ค้างทั้งหมดของ M8 ที่ทำได้บนเครื่องนี้ผ่านแล้ว ยกเว้นถอดสายจริงและหลาย Interface พร้อมกัน)
2. ข้อควรทำใน design/UX: ข้อความ Confirm ต้องบอกว่า Connection เดิมอยู่เส้นเดิม ย้ายเฉพาะ Connection ใหม่; แอปอ่าน Metric จริงตอนเปิดและเป็นระยะ (ค่า runtime ถูก Adapter reset ล้างได้); ถอดสายจริงยังไม่ได้ทดสอบ; Spike Admin ครั้งต่อไปต้องขออนุญาตใหม่ทุกครั้ง

## สถานะ
- 2026-12-12 M8 Spike ครบ (ผู้ใช้กด UAC 2 รอบ, คืนค่าเดิมครบ): docs/m8-design-th.md (ร่าง) + rust/metric-spike (list/set/set-auto/restore/best; `node scripts/rust-runner.mjs metric-spike test` 3 ผ่าน). เครื่องนี้: Wi-Fi ifIndex2 `{0664F5DE}` metric 10/10 = เส้นหลัก (effective 20), Ethernet ifIndex15 `{CA2D5470}` 50/50 (effective 100) ทั้งคู่ manual; เคยเขียน label สลับกันแล้วแก้ (ต้องแมปชื่อจาก Discovery ห้ามเดา). พิสูจน์แล้ว: SitePrefixLength=0 ไม่จำเป็น, GetBestRoute2 ชี้ 2→15→2 ตามสลับ/คืน, restore automatic=true ถูก, Socket เดิมยังใช้ได้หลังสลับ, ping สะดุด ~1s ต่อช่วง (413 ping/4 timeout). รอบเพิ่มผ่านครบ: โหลดหนัก 215MB ไม่สะดุด (Connection เดิมอยู่เส้นเดิม ย้ายเฉพาะ Connection ใหม่), Disable Adapter ระหว่างสลับ, ฆ่ากระบวนการกลางทางแล้วกู้ด้วย --pending/--restore, state เสียถูกปฏิเสธ; เจอ+แก้บั๊ก restore เติม default/ทับ state ค้าง (triage แล้ว, test 5 ผ่าน); พบ Metric เป็น runtime (ไม่อยู่ Registry, Disable/Enable ทำให้ manual 50 เป็น auto 25) ต้องอ่านค่าจริงเสมอ รายละเอียดใน docs/m8-design-th.md (ยังไม่ commit)
- 2026-12-12 ผู้ใช้ Login Portal ใหม่ รันสคริปต์ซ้ำ: ทั้งสองการ์ด not_detected + Internet OK = recovery จริงผ่าน; ภาพก่อน/หลังใน docs/screenshots (m6-portal-expiry-live-before.png / m6-portal-expiry-live.png); ข้อค้าง M6 ปิดครบ; commit d1f2740 และ PR #10 (https://github.com/iE4rthDEV/twinether/pull/10) merge เข้า main แล้ว (b16b517); develop ff ตรง main
- 2026-12-12 Portal expiry จริงผ่าน: Wi-Fi=HTTP 302 Login Required, Ethernet=HTTP 200 ไม่พบ; docs/m6-acceptance-th.md เปลี่ยนเป็น Closed + สคริปต์ read-only scripts/verify-m6-portal-expiry.mjs + ภาพ docs/screenshots/m6-portal-expiry-live.png (ยังไม่ commit); verify-m6-live.mjs fail ตอนนี้เพราะคาดว่าทุกการ์ด not_detected ซึ่งเป็นผลจาก Wi-Fi หมดอายุ ไม่ใช่บั๊ก
- 2026-12-11 23:47 npm run build:win ผ่าน: dist/twinether-0.1.0-setup.exe (NSIS x64, ~124MB, ไม่ sign) และ network-agent.exe อยู่ใน resources; config electron-builder/Path Resolution (process.resourcesPath) มีอยู่แล้ว; 
- 2026-12-11 23:55 ติดตั้ง silent (/S, per-user ไม่ใช้ Admin) ที่ %LOCALAPPDATA%\Programs\twinether แล้ว; รันด้วย PATH ตัด Node/Rust (หาไม่เจอ) Agent ถูกเรียกจาก resources\network-agent.exe และไม่มี process ค้างหลังปิดหน้าต่าง; 
- verify-m6-live.mjs ชี้ตัวติดตั้งผ่าน (2 การ์ด Internet OK/Portal ไม่พบ/Loss 0/10, ไม่มี page error); เขียน docs/m7-acceptance-th.md (ยังไม่ commit); 
- Wi-Fi disconnect บนตัวติดตั้งผ่าน (scripts/verify-m7-wifi-drop.mjs ใหม่ ยังไม่ commit; Ethernet ไม่ดับ, ต่อกลับ OK, ไม่มี process ค้าง); 
- Ethernet disconnect (ผู้ใช้ถอดสายเอง) ผ่านบนตัวติดตั้ง: Offline ใน ~13s, Wi-Fi ไม่กระทบ, เสียบกลับแล้ว OK, ไม่มี process ค้าง (scripts/verify-m7-ethernet-drop.mjs ใหม่ ยังไม่ commit); 
- DNS failure ผ่านบนตัวติดตั้ง (บล็อก port 53 เฉพาะ Agent ผ่าน Firewall rule ชั่วคราว, UAC กดโดยผู้ใช้): DNS ไม่ตอบ/Internet Timeout ไม่ใช่ Offline, ปลดแล้วกลับ OK, rule เหลือ 0; scripts/verify-m7-dns-block.mjs ใหม่ (ยังไม่ commit); 
- Uninstall ผ่าน (/S, exit 0, ลบ dir+registry+shortcut, ไม่มี process ค้าง; เหลือ %APPDATA%\twinether กับ Local\twinether-updater ตั้งใจไม่ลบ); ตอนนี้แอปไม่ได้ติดตั้งแล้ว; 
- commit d165865 push develop และเปิด PR #8 (https://github.com/iE4rthDEV/twinether/pull/8) และ merge เข้า main แล้ว (218be71); develop sync ตรง main; PR #9 (ปิด M7 พร้อมข้อจำกัด) merge เข้า main แล้ว (bf93589) และ develop sync ตรง main; checklist M7 ใน brief อัปเดตแล้ว (VM สะอาด + Portal expiry จริงยังไม่ติ๊ก), uninstall, VM สะอาด (ไม่ทำ)
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ใช้งานครบ (ปิด M3/Release 1); overnight soak ตัดทิ้งเพราะต้องปิดคอม ไม่นับเป็นข้อค้าง; docs/README/brief อัปเดตแล้ว; PR #7 merge เข้า main (56a303a) แล้ว; develop sync จาก main และ push แล้ว ตรง origin พร้อมเริ่มงานถัดไป

## ไฟล์ที่แตะ
- docs/m7-acceptance-th.md: หลักฐาน M7 (ใหม่)
- README.md, docs/m3-m5-acceptance-th.md, docs/m6-acceptance-th.md, docs/project-brief-th-v2.md: สถานะ M3 one-week/overnight soak

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/m6-diagnostics/win-unpacked/TwinEther.exe
- หลักฐาน M6: docs/m6-acceptance-th.md; ภาพ local docs/screenshots/m6-diagnostics-*.png
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-12 M8 Spike + design doc: พิสูจน์สลับเส้น/Rollback/กู้หลังถูกฆ่า/โหลดหนักบนเครื่องจริง และแก้บั๊ก rollback state; PR #11 merge เข้า main แล้ว (6f3e290)
- 2026-12-12 ปิดข้อค้างสุดท้ายของ M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery หลัง Login ผ่าน; PR #10 merge เข้า main แล้ว
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ครบ; ตัด overnight soak: ปิด M3/Release 1 ในเอกสาร; PR #7 (https://github.com/iE4rthDEV/twinether/pull/7) merge แล้ว พร้อม CLAUDE.md (ไม่ใส่ Generated with Claude Code ใน PR, ไม่ใส่ Co-Authored-By ใน commit)
- 2026-12-11 ปิดรอบ M6: Packet Loss/Captive Portal/Event Log ส่งขึ้น develop และ PR #6 merge เข้า main แล้ว (https://github.com/iE4rthDEV/twinether/pull/6); Node57/Rust30, lint/typecheck/build/package, controlled TCP/UI/axe และ Ethernet+Wi-Fi live ผ่าน; ข้อค้างจริงอยู่ใน การตัดสินใจ
- 2026-12-08 เขียน docs/m4-walkthrough-th.md และ m5-walkthrough-th.md จากโค้ดจริง + ลิงก์ใน README; commit e6afd2f และ merge เข้า main ผ่าน PR #5 แล้ว
- 2026-12-08 ปิดงาน M5 Internet Health แยก Interface: commit 4d83978 merge เข้า main ผ่าน PR #4 แล้ว; M3 one-week ยังเปิดอยู่
- 2026-12-05 M5 per-interface DNS/HTTPS ส่งมอบครบ: Node36/Rust26, packaged สองISP/failure isolation/route switching/Start-Stop/Light-Dark ผ่าน และย่อการตัดสินใจเหลือ13ข้อ
- 2026-12-05 PR #3 รวมงาน Discovery/UX Summary merge เข้า main แล้ว; Body ภาษาไทย + Changes/Validation/Remaining validation ตามรูปแบบ PR ที่ผู้ใช้เลือก
- 2026-12-05 แก้ UX count/partial traffic summary, regression ใหม่14เคส/Nodeรวม31, lint/typecheck/build/package และ live Light/Dark ผ่าน; คืนselectionเฉพาะLANและเปิดMonitoringกลับ
- 2026-12-05 ปิดรอบตรวจรับ M3–M5/แก้ stale discovery ตามผู้ใช้: Node17/Rust26, lint/typecheck/build/package, live สอง ISP/route switching/DNS block และ physical 2→1→2 ผ่าน; ผลและข้อจำกัดที่ docs/m3-m5-acceptance-th.md
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-02–04 ตั้งโปรเจกต์/M1–M4/UX และ M5 CLI/Default Route เดิมผ่านตาม brief, walkthroughs และประวัติ Git
