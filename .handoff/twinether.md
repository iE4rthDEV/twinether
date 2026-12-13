# Handoff: twinether
Updated: 2026-12-13 11:10 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
แก้ DNS ของ captive portal เมื่อใช้ Wi-Fi และ Ethernet พร้อมกัน โดยเลือก lifecycle แล้วออกแบบและทดสอบการคืนค่าก่อนใช้งานจริง

## ขั้นต่อไป
1. ออกแบบและ implement ส่วนเบื้องหลังที่ปลอดภัย ทำงานหลัง boot/ปิดแอป และกู้กฎค้าง; เริ่มจาก `docs/design/portal-dns-design-th.md` และ pure policy ที่เพิ่มไว้
2. ต่อ UI/การตั้งค่าและทดสอบ recovery; ก่อนเปิด UAC ทุกครั้งถามความพร้อมตาม AGENTS.md

## สถานะ
- DNS จาก Ethernet ตอบ portal เป็น 10.11.10.10 แต่ DNS ของ Wi-Fi ตอบ gateway; `hosts` ชั่วคราวยังอยู่ใน Windows และ login ได้
- ทดลอง NRPT เฉพาะ portal แทน hosts พร้อม logout/login จริงผ่าน ทั้งสองเส้นเข้า Internet ได้; ลบกฎทดลองและคืน hosts แล้ว
- ผู้ใช้เลือกให้ทำงานตลอด แม้ปิด TwinEther และหลัง boot; เพิ่ม pure policy, transaction journal และ reconcile ใน `src/main/portal-dns-*.ts`; mock tests 7 เคส, typecheck:node และ scoped ESLint ผ่าน แต่ยังไม่มี backend หรือ service จริง
- ยังไม่ implement วิธีถาวร; browser Secure DNS และ recovery หลัง boot/kill ยังไม่ทดสอบ

## การตัดสินใจ
- Portal DNS hybrid (grill 2026-12-13): รองรับหลาย Wi-Fi, ทำงานแม้ปิด TwinEther/หลัง boot, ผู้ใช้เลือกเปิดเอง; ทำงานเมื่อ Wi-Fi ที่ตั้งไว้ต่อแม้ไม่มี Ethernet; แอปเสนอชื่อ portal ให้ผู้ใช้ยืนยัน; ปิดฟีเจอร์ลบกฎแต่เก็บรายการ; กฎชนให้หยุดและแจ้ง, DNS เปลี่ยนให้ตรวจเส้นทางก่อนปรับเอง, กู้ไม่สำเร็จให้แสดงสถานะและปุ่มลองใหม่; รายละเอียดอื่นยังอยู่ระหว่าง grill ไม่ถือว่าอนุมัติ design ทั้งหมด
- Portal DNS grill: ขอ UAC ติดตั้ง/ถอนตัวจัดการและเพิ่ม/แก้/ลบรายการ; ถอน TwinEther เก็บกวาด task และกฎ พร้อมให้เลือกเก็บ/ลบ config; เสนอย้าย hosts เฉพาะบรรทัดทดลองเมื่อยืนยัน ownership และคืนค่าถ้าย้ายล้มเหลว
- Portal DNS grill: จับคู่ SSID/interface พร้อมตรวจ access point ที่อนุญาต (MAC ปลอมได้ ไม่ใช่ authentication); กฎครอบคลุมเฉพาะชื่อ portal; ผู้ใช้เลือก DNS จากรายการที่ Wi-Fi แจก; นโยบายเมื่อ AP/DNS เปลี่ยนยังต้องตัดสินใจ
- Portal DNS grill: อนุญาตหลาย access point ต่อ Wi-Fi แต่ผู้ใช้เพิ่มเอง; พบ AP ที่ไม่อนุญาตหรือ DNS ที่เลือกหายจาก DHCP ให้หยุดใช้กฎและแจ้ง ไม่เดาเลือกเอง (ปรับ Q8 ตามนี้); ถ้าลบกฎไม่ได้ต้องแจ้งว่าค้าง
- Portal DNS grill: อ่านข้อมูลเครือข่ายไม่ครบให้ลบกฎและตรวจใหม่ แต่หาวิธีลดสะดุดโดยไม่คงกฎขณะตรวจไม่ผ่าน; ต้องแจ้ง Windows notification แม้ TwinEther ปิด; รอบแรกหนึ่ง Wi-Fi ต่อหนึ่ง portal
- Portal DNS grill: เปลี่ยน AP แล้วระบุ AP ปัจจุบันไม่ได้ให้ลบกฎก่อนและสร้างกลับเมื่อผ่าน; notification ใช้ตัวช่วยใน user session เริ่มเมื่อ sign in และเก็บสถานะย้อนหลัง; เริ่มตรวจเมื่อเกิด network event และวัดเวลาจริงก่อนกำหนด SLO
- Portal DNS grill: แสดงสถานะสร้างกฎ/DNS/portal หรือ Internet แยกตามหลักฐาน ไม่ login แทน; หากสอง Wi-Fi พร้อมกันใช้ hostname เดียวกันให้หยุดและแจ้ง; เก็บเฉพาะ hostname ที่ยืนยัน ไม่เก็บ URL เต็มหรือข้อมูล login
- Portal DNS grill: ถอนแอปให้เลือกเก็บ config (ค่าเริ่มต้นเก็บ) แต่ต้องลบ task/กฎ; หาก cleanup ล้มเหลวให้พยายามหยุดถอนและแจ้ง ต้องตรวจข้อจำกัด installer; acceptance ต้องทดสอบ login, สองเส้น, AP/DNS mismatch, ปิดแอป, reboot, uninstall/recovery บนเครื่องจริง
- Portal DNS grill: รุ่นแรก DNS server IPv4 เท่านั้น ไม่ปิด IPv6; ใช้ network event ร่วมกับตรวจซ้ำ; ตัวจัดการตายให้พยายามเริ่มใหม่และกู้กฎ อาจมีกฎค้างช่วงหนึ่ง
- Portal DNS grill: ไม่แก้ Secure DNS ของ browser เอง; ย้าย hosts โดยตรวจ ownership ตั้งกฎ ลบเฉพาะบรรทัดทดลอง ตรวจ DNS/login จริง และคืน hosts หากไม่ผ่าน; รอผู้ใช้ยืนยันสรุปแผนก่อน implementation
- Portal DNS spec/tickets: ผู้ใช้อนุมัติ breakdown; spec #15 และตั๋ว #16–#21 เผยแพร่พร้อม ready-for-agent และ native blockers; เริ่ม #16 ก่อน; ร่าง local อยู่ docs/portal-dns-spec.local.md (ignored)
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
- 2026-12-13 จัด docs เป็น guides/acceptance/design และเพิ่มสารบัญ; แก้ลิงก์และตรวจ Markdown links ในเครื่องผ่าน 23 รายการ; local reports/screenshots อยู่ตำแหน่งเดิม
- 2026-12-13 ปรับ AGENTS.md: เพิ่มภาพรวม โครงสร้าง คำสั่งและแนวทางเฉพาะ TwinEther; ตรวจ path/scripts และ Prettier ผ่าน
- 2026-12-13 M9 Auto Failover: PR #14 merge เข้า main แล้ว (a6a340e); failover/failback, watchdog, UAC, Sleep/Resume และกู้หลัง kill Helper ผ่าน เคสที่ยังไม่ทดสอบอยู่ใน docs/design/m9-design-th.md
- 2026-12-12 M8 Manual Switch: Helper + ต่อแอป + ทดสอบ Admin/แอปติดตั้งจริง (กด Yes/No) + แก้บั๊ก UAC cancel; PR #11, #12, #13 merge เข้า main แล้ว (0db4c9d)
- 2026-12-12 M8 Spike + design doc: พิสูจน์สลับเส้น/Rollback/กู้หลังถูกฆ่า/โหลดหนักบนเครื่องจริง และแก้บั๊ก rollback state; PR #11 merge เข้า main แล้ว (6f3e290)
- 2026-12-12 ปิดข้อค้างสุดท้ายของ M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery หลัง Login ผ่าน; PR #10 merge เข้า main แล้ว
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ครบ; ตัด overnight soak: ปิด M3/Release 1 ในเอกสาร; PR #7 (https://github.com/iE4rthDEV/twinether/pull/7) merge แล้ว พร้อม CLAUDE.md (ไม่ใส่ Generated with Claude Code ใน PR, ไม่ใส่ Co-Authored-By ใน commit)
- 2026-12-11 ปิดรอบ M6: Packet Loss/Captive Portal/Event Log ส่งขึ้น develop และ PR #6 merge เข้า main แล้ว (https://github.com/iE4rthDEV/twinether/pull/6); Node57/Rust30, lint/typecheck/build/package, controlled TCP/UI/axe และ Ethernet+Wi-Fi live ผ่าน; ข้อค้างจริงอยู่ใน การตัดสินใจ
- 2026-12-08 เขียน docs/guides/m4-walkthrough-th.md และ m5-walkthrough-th.md จากโค้ดจริง + ลิงก์ใน README; commit e6afd2f และ merge เข้า main ผ่าน PR #5 แล้ว
- 2026-12-08 ปิดงาน M5 Internet Health แยก Interface: commit 4d83978 merge เข้า main ผ่าน PR #4 แล้ว; M3 one-week ยังเปิดอยู่
- 2026-12-05 M5 per-interface DNS/HTTPS ส่งมอบครบ: Node36/Rust26, packaged สองISP/failure isolation/route switching/Start-Stop/Light-Dark ผ่าน และย่อการตัดสินใจเหลือ13ข้อ
- 2026-12-02–05 M0–M5: ตั้งโปรเจกต์, Desktop Monitoring/Health Bento, Binding CLI, UX Summary และตรวจสอง ISP/route switching; PR #1/#3 และหลักฐานใน docs/acceptance/m3-m5-acceptance-th.md กับ docs/design/ux-refresh-th.md
