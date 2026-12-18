# ข้อเสนอแบ่งงาน TwinEther UI Overhaul

สถานะ: **อนุมัติและสร้าง issues แล้ว**; เลขหัวข้อเป็นลำดับในแผน ไม่ใช่ issue number

Issue ตามลำดับ: [1 #38](https://github.com/iE4rthDEV/twinether/issues/38), [2 #39](https://github.com/iE4rthDEV/twinether/issues/39), [3 #40](https://github.com/iE4rthDEV/twinether/issues/40), [4 #41](https://github.com/iE4rthDEV/twinether/issues/41), [5 #42](https://github.com/iE4rthDEV/twinether/issues/42), [6 #43](https://github.com/iE4rthDEV/twinether/issues/43), [7 #44](https://github.com/iE4rthDEV/twinether/issues/44), [8 #45](https://github.com/iE4rthDEV/twinether/issues/45), [9 #46](https://github.com/iE4rthDEV/twinether/issues/46), [10 #47](https://github.com/iE4rthDEV/twinether/issues/47). สถานะและ dependencies ใน GitHub เป็นข้อมูลล่าสุด

Parent spec: [UI overhaul #37](https://github.com/iE4rthDEV/twinether/issues/37). Design reference: [prototype และคำแนะนำ](https://github.com/iE4rthDEV/twinether/tree/8bcc10d/src/renderer/prototype), [TwinEther mapping](https://github.com/iE4rthDEV/twinether/blob/8bcc10d/docs/design/twinether-token-mapping-th.md), [Discord public website token inventory](https://github.com/iE4rthDEV/twinether/blob/8bcc10d/docs/design/discord-design-tokens.md). Prototype เป็นหลักฐานการออกแบบ ไม่ใช่ production code; Discord inventory เป็น website asset ไม่ใช่ token ของ Discord client ที่ยืนยันแล้ว

ทุก ticket ที่แตะ UI ต้องรักษา Light/Dark, keyboard/focus, reduced motion และความหมายของข้อมูลจริงตาม parent spec; ใช้ UI tests ที่ preload bridge/backend จำลองเป็นหลัก พร้อม checks ตามความเสี่ยง ห้ามเปลี่ยน network หรือ hosts จริงด้วย mock tests. การทดสอบจริงที่เปลี่ยน Metric/Firewall ต้องได้รับอนุญาตแยกแต่ละรอบและคืนค่าเดิม; การทดสอบจริงที่แตะ hosts/NRPT/task ต้องได้รับอนุญาต และก่อนทุก UAC ต้องถามความพร้อมแยกพร้อมบอกขั้นตอนและ Yes/No

## 1. ส่งมอบ shell ใหม่พร้อม monitoring ที่ใช้งานได้

**Blocked by:** ไม่มี

**What to build:** ผู้ใช้เข้าแอปและเห็น app shell/sidebar โทน B พร้อมสถานะ Agent และเริ่ม/หยุด monitoring จาก Dashboard ได้จริง โดยยังเข้าถึงความสามารถเดิมได้ระหว่างทยอยเปลี่ยน UI

**Acceptance criteria:**
- [ ] sidebar มีชื่อเมนูพร้อมไอคอนและ Settings ล่างสุด; โครงนำทางและ focus ใช้งานด้วย keyboard ได้
- [ ] สี/typography ตามทิศทางที่ตกลง, theme switch ชื่ออ่านได้, Light/Dark และ system/saved preference เดิมไม่เสีย
- [ ] แสดง Agent starting/ready/unavailable และ restart ตามข้อจำกัดจริง; แสดง monitoring stopped/running/busy/error พร้อมเริ่ม/หยุดผ่าน bridge ที่มี
- [ ] navigation/theme ไม่ทำ session หรือ sample history หาย; ไม่มีข้อมูล mock ใน UI จริง และยังเข้าถึง route, diagnostics, events และ Portal DNS เดิมได้
- [ ] UI fixture ตรวจ navigation, theme, Agent failure, start/stop และ session lifecycle รวม accessibility ที่เกี่ยวข้อง

## 2. Dashboard เปรียบเทียบ network พร้อม drill-down

**Blocked by:** 1

**What to build:** ผู้ใช้ดู Wi-Fi/Ethernet คู่หลัก สถานะและ traffic/health ที่ถูกต้องในตำแหน่งคงที่ แล้วไปดูรายละเอียด adapter ได้

**Acceptance criteria:**
- [ ] แสดงคู่ที่มีอยู่หรือสถานะยังไม่เลือก/ไม่พบ/เส้นเดียว โดยไม่สร้างข้อมูล; รองรับ adapter อื่นผ่านทางเข้ารายละเอียดเดิม
- [ ] แสดง traffic จริงราย interface พร้อมหน่วยและกราฟที่แยก download/upload มากกว่าสี; ค่า unavailable/stale/stopped ไม่ถูกแสดงเป็น live หรือศูนย์ปลอม
- [ ] แยก link, gateway, DNS, Internet, HTTPS latency และ gateway packet loss ตามขอบเขตและสถานะจริง; unknown/local error ไม่ถูกตีเป็น failure หรือ success
- [ ] มี summary/detailed display บนโครงเดิมและ drill-down ไป adapter ที่ถูกต้อง; ค่าตั้งต้น summary จนกว่าจะมี preference ใน ticket 3
- [ ] UI fixture ครอบคลุมสองเส้น, เส้นหนึ่งหลุด, ไม่มีข้อมูล, Agent/error, กราฟ และ accessibility

## 3. Onboarding และ Settings สำหรับมุมมองกับคู่ network

**Blocked by:** 2

**What to build:** ผู้ใช้เลือกมุมมองและคู่ network ตอนแรกหรือข้ามได้ แล้วเปลี่ยนภายหลังใน Settings โดยไม่เริ่ม monitoring/เปลี่ยน route เอง

**Acceptance criteria:**
- [ ] onboarding แยกเลือก summary/detailed กับแนะนำคู่เป็นสองขั้น; ย้อนกลับ/ข้ามได้ ข้ามระดับรายละเอียดเป็น summary และเข้าแอปได้เมื่อมีเส้นเดียวหรือไม่พบ adapter
- [ ] ค่ามุมมองและคู่แสดงผลจำข้ามการเปิดแอป; จัดการค่าเสีย, adapter หาย, existing users และ storage failure พร้อมข้อความที่ตรงผลจริง
- [ ] display pair ไม่เท่ากับ monitoring selection หรือ route; ไม่เปลี่ยน selection ของ monitoring ระหว่าง session หรือ Auto lock โดยเงียบ ๆ และอธิบายทางออก
- [ ] Settings สลับ theme, detail และ pair ได้; ปุ่มธีมกับ Settings ไม่ทำ session เดิมหาย
- [ ] UI fixture ตรวจ first run/skip/multiple adapters/persistence/failure และ keyboard ทั้งสองธีม

## 4. Manual route และการคืนค่าที่ตรวจยืนยันได้

**Blocked by:** 1

**What to build:** ผู้ใช้ดู route/target และเปลี่ยนหรือคืน Manual route จากหน้าเส้นทาง โดยเห็นผลตามสถานะ Windows/Helper จริง

**Acceptance criteria:**
- [ ] แสดง winner จาก authoritative status แยก target/intent; ตรงกัน, ไม่ตรงกัน และยังเปรียบเทียบไม่ได้ไม่สับสนกัน ทั้งหน้าเส้นทางและ Dashboard
- [ ] แสดงข้อจำกัดของ default route และ existing connections พร้อม confirmation ก่อนคำสั่ง privileged
- [ ] แสดง pending, restore, invalid state, denied/timeout, Helper unavailable และ readback failure โดยไม่อ้างว่าคืนหรือสลับสำเร็จก่อนตรวจ status
- [ ] คง boundary/preload validation และ Manual lock เมื่อ Auto active/recovery; ไม่แอบเปลี่ยน policy/Metric ใน UI
- [ ] fixture ตรวจ route/target, manual pending/restore, failure และ accessibility โดยไม่เปลี่ยน Metric จริง

## 5. Auto Failover และ Recovery ข้ามหน้าจอ

**Blocked by:** 4

**What to build:** ผู้ใช้ตั้งคู่ Auto ตรวจสถานะ/เหตุผล หยุดและกู้ค่าได้จากหน้าเส้นทาง พร้อมเห็นสถานะตรงกันบน Dashboard

**Acceptance criteria:**
- [ ] แสดงเงื่อนไขเริ่มจริง: physical/connected/IPv4/route, monitoring ทั้งคู่, winner และ pending; ไม่สร้างผลตรวจจาก UI
- [ ] แยก preferred/backup, target และ authoritative winner รวม phase/reason/cooldown ตาม contract; unknown/stale/local error ไม่กลายเป็น success หรือ network failure
- [ ] แสดง arming/switching/verification/preferred/backup/paused/stopping/recovery; Manual controls ล็อก และ stop monitoring รอ Auto restore/readback สำเร็จก่อนหยุด session
- [ ] แสดง recovery valid/invalid, UAC cancel/timeout และ readback ไม่ได้; ไม่บอกคืนค่าสำเร็จก่อน authoritative status ยืนยัน
- [ ] fixture ตรวจ Auto lifecycle, failure, cross-page status, manual lock และ stop monitoring; policy/Helper regression ที่เกี่ยวข้องยังผ่าน

## 6. หน้าวินิจฉัย adapter และข้อมูลเครือข่ายจริง

**Blocked by:** 2

**What to build:** ผู้ใช้กดจาก Dashboard ไปดู Gateway/DNS/Internet/packet loss และ adapter อื่นในหน้าวินิจฉัยได้ โดยไม่เสียความสามารถเดิม

**Acceptance criteria:**
- [ ] drill-down เลือก adapter ถูกต้องและมี keyboard navigation, empty/disconnected/stale/error states
- [ ] แยกผล link, gateway, DNS, Portal และ Internet และอธิบาย HTTPS latency / gateway packet loss อย่างถูกต้อง
- [ ] system/virtual interfaces และรายละเอียดที่มีอยู่ยังเข้าถึงได้; ไม่สร้างข้อมูลที่ Agent ไม่ส่ง
- [ ] รักษา interface binding, route/source verification และข้อห้าม unbound fallback; local error/unknown ไม่ถูกนับเป็น network failure
- [ ] fixture ตรวจแยก interface, state ที่ไม่พร้อม และ accessibility ผ่าน bridge

## 7. Portal DNS: ตรวจหลักฐานและจัดการ profiles

**Blocked by:** 6

**What to build:** ผู้ใช้ตรวจสถานะ Portal DNS ราย Wi-Fi และเพิ่ม แก้ ลบ เปิด ปิด หรือกู้ profiles ผ่าน flow ที่บอกผลจริง

**Acceptance criteria:**
- [ ] แยก observation, rule/profile status, DNS evidence, Portal และ Internet รวม stale/unavailable และ Wi-Fi เปลี่ยนระหว่างตรวจ
- [ ] DNS เลือกตาม DHCP/contract; AP เป็น MAC ถูกต้องไม่ซ้ำและไม่เกิน 16 รายการ; แสดง validation และผลแบบไม่เดา
- [ ] profile CRUD/enable/disable/recovery ครอบคลุมหลาย profile, busy, protected install, UAC cancel/timeout และ readback failure
- [ ] ใช้ bridge/Helper ตาม privilege model เดิม; success ไม่แปลว่ากฎ active จน status ยืนยัน
- [ ] fixture ตรวจ positive/negative รวม conflicting DNS, no evidence และ keyboard/accessibility โดยไม่แตะ hosts/NRPT จริง

## 8. Hosts migration: ย้าย ยืนยัน และกู้รายการทดลอง

**Blocked by:** 7

**What to build:** เมื่อพบรายการ hosts ที่เกี่ยวข้อง ผู้ใช้เห็นการ์ดใน Portal DNS และทำ migration หรือคืนค่าผ่าน flow ที่อธิบายผลกระทบได้

**Acceptance criteria:**
- [ ] แสดง candidate/awaiting-login/conflict/recovery เฉพาะเมื่อเกี่ยวข้อง พร้อม prerequisite active profile/ownership และรายละเอียดเทคนิค; conflict หยุด ไม่มี force
- [ ] ก่อนสั่งบอกผลกระทบและ UAC; ผู้ใช้ลอง login เองแล้วกดยืนยันภายใน 15 นาที หรือสั่งคืนทันทีเมื่อไม่ผ่าน
- [ ] เปลี่ยนหน้าไม่สั่ง rollback; status กลับมาจาก contract/journal ตามจริง ไม่มี countdown ถ้า API ไม่ส่ง deadline
- [ ] หมดเวลาแสดงว่าระบบพยายามคืนเมื่อ Helper ทำงานครั้งถัดไป; rollback-failed เตือนค้างพร้อมทางลองใหม่ ไม่ทับรายการที่ ownership ตรวจไม่ได้
- [ ] fixture ตรวจ success, denied/timeout, verify failure, conflict, awaiting, rollback failure และกลับหลังเปลี่ยนหน้า; ไม่แตะ hosts จริง

## 9. เหตุการณ์ของ monitoring session

**Blocked by:** 1

**What to build:** ผู้ใช้ดูเหตุการณ์ล่าสุดบน Dashboard และดูรายการ session ในหน้าเหตุการณ์โดยไม่เข้าใจว่าประวัติถาวร

**Acceptance criteria:**
- [ ] Dashboard แสดง 2–3 รายการล่าสุดตามเวลา และหน้ารายการแสดงล่าสุดก่อนหรือ empty state
- [ ] Stop คงประวัติ, Start ใหม่ที่สำเร็จล้างประวัติ, navigation/theme คง session; ปิดแอป/restart Agent รีเซ็ตตาม contract เดิม
- [ ] unknown/unavailable ไม่สร้าง outage ปลอม และ interface disconnect ไม่สร้างเหตุการณ์ซ้ำจาก stale probe
- [ ] ข้อความบอกว่าเป็น session log ไม่ใช่ persistent/export; UI fixture ตรวจ lifecycle และ accessibility

## 10. เชื่อม flow ทั้งแอปและตรวจ regression ก่อนส่งมอบ

**Blocked by:** 3, 5, 8, 9

**What to build:** ผู้ใช้ทำงานต่อเนื่องจาก onboarding ไป monitoring, ตรวจปัญหา, route/recovery และกลับมาดูสถานะได้โดย session และความหมายข้อมูลไม่หลุดข้ามหน้า

**Acceptance criteria:**
- [ ] ทดสอบเส้นทางข้ามหน้าตั้งแต่ first run/เลือกคู่, เริ่ม monitor, เส้นหลุด/unknown, ตรวจ diagnostics, route/Auto, Portal/hosts และกลับ Dashboard โดยทุกหน้าสอดคล้องกับข้อมูลจาก bridge
- [ ] ทดสอบ session ไม่หลุดเมื่อเปลี่ยนหน้า/ธีม, การหยุดเมื่อ Auto ต้อง recovery และข้อมูล preference ไม่พร้อม; ไม่แสดง mock UI/data ใน production
- [ ] ตรวจ accessibility keyboard/focus/dialog, reduced motion, contrast จริงทั้งสองธีม, automated axe และ manual screen reader/Windows scaling ตามความพร้อมของเครื่อง; ระบุผลที่ยังไม่ได้ตรวจ
- [ ] รัน typecheck/lint/Node และ UI regression ที่เกี่ยวข้อง; Agent/Helper/probe checks ตามส่วนที่แตะ พร้อมบันทึกข้อจำกัด
- [ ] แยก real Metric/Firewall/hosts/NRPT/task tests ที่ต้องขออนุญาตเป็นรายรอบ และถามพร้อมก่อนทุก UAC; ไม่อ้างว่าผ่าน real test ถ้าไม่ได้รัน
