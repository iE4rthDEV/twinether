> ถูกแทนที่บางส่วนด้วย [plan UI redesign แนว Windows 11](twinether-win11-redesign-plan-th.md) ในเรื่องหน้าตา เมนู และการจัดหน้า กติกาด้านความถูกต้องของ network, UAC และ recovery ในเอกสารนี้ยังมีผล

## Problem Statement

ผู้ใช้ TwinEther ต้องดูสถานะ Wi-Fi และ Ethernet พร้อมกัน เข้าใจว่า Windows เลือก default route ใด ดูความพร้อม Auto Failover และตรวจปัญหาได้โดยไม่ต้องไล่ข้อมูลหลายส่วน แต่ UI ปัจจุบันกระจายการควบคุมและรายละเอียดไว้ในบริเวณที่เข้าถึงยาก การรื้อ UI จึงต้องจัดลำดับข้อมูลและงานใหม่ทั้งแอป โดยยังแสดงข้อจำกัดของ network และสถานะที่ไม่ทราบตามจริง

## Solution

ออกแบบและพัฒนา UI ใหม่ทั้งแอปสำหรับ Windows 11 โดยมี Dashboard แสดงคู่ Wi-Fi/Ethernet, traffic, route, Auto Failover และเหตุการณ์ล่าสุด พร้อมหน้าเส้นทาง วินิจฉัย เหตุการณ์ และตั้งค่า ใช้แนวภาพโทน B ที่ผู้ใช้เลือก: Dark เกือบดำ การ์ดเทาเข้ม ข้อความขาว น้ำเงินเป็นจุดเน้น ได้แรงบันดาลใจจาก GO Fast พร้อม Light theme ที่อ่านได้ชัด โดยไม่อ้างว่าค่าสีเป็น token ของ GO Fast

ผู้ใช้อนุญาตให้จัดโครงหน้า navigation และ component ใหม่ และเสนอเปลี่ยนหรือตัดพฤติกรรมเดิมเมื่อมีเหตุผล UX ชัดเจน การตัดความสามารถหรือเปลี่ยน network behavior ที่มีอยู่ต้องระบุผลกระทบและตกลงเป็นรายกรณี ไม่ถือว่าการอนุมัติ redesign เท่ากับอนุมัติลบฟีเจอร์ทั้งหมด

## User Stories

1. ในฐานะผู้ใช้ ฉันต้องการเห็น Wi-Fi และ Ethernet คู่หลักในหน้าเดียว เพื่อเทียบสถานะได้เร็ว
2. ในฐานะผู้ใช้ ฉันต้องการให้การ์ดทั้งสองอยู่ตำแหน่งคงที่เมื่อสถานะเปลี่ยน เพื่อไม่ต้องมองหาข้อมูลใหม่
3. ในฐานะผู้ใช้ ฉันต้องการเห็นสถานะเชื่อมต่อของแต่ละ adapter แยกจากผลตรวจ Internet เพื่อไม่เข้าใจว่าการเชื่อมต่อเท่ากับออนไลน์
4. ในฐานะผู้ใช้ ฉันต้องการเห็น download และ upload ของแต่ละ interface พร้อมหน่วย เพื่อเข้าใจ traffic ปัจจุบัน
5. ในฐานะผู้ใช้ ฉันต้องการกราฟสั้นที่แยก download/upload ด้วยรูปแบบเส้นและคำอธิบาย เพื่ออ่านได้โดยไม่พึ่งสีอย่างเดียว
6. ในฐานะผู้ใช้ ฉันต้องการเห็น gateway, DNS และ Internet แบบสรุปแยกกัน เพื่อรู้ว่าปัญหาอยู่ชั้นใด
7. ในฐานะผู้ใช้ ฉันต้องการเห็นข้อมูลที่ไม่พร้อมเป็น unknown หรือไม่มีค่า เพื่อไม่เข้าใจว่าค่าเป็นศูนย์หรือสำเร็จ
8. ในฐานะผู้ใช้ ฉันต้องการให้กรณีสายหลุด, Agent ไม่พร้อม และข้อมูลเก่าแสดงต่างกัน เพื่อเลือกวิธีแก้ได้ถูก
9. ในฐานะผู้ใช้ ฉันต้องการกดจากการ์ดไปดูรายละเอียด adapter ที่เกี่ยวข้อง เพื่อวินิจฉัยต่อได้
10. ในฐานะผู้ใช้ ฉันต้องการเห็น route ที่ Windows รายงานและ target ของ TwinEther แยกกัน เพื่อไม่สับสนความต้องการกับผลที่ตรวจได้
11. ในฐานะผู้ใช้ ฉันต้องการเห็นสถานะตรงกัน ไม่ตรงกัน หรือยังเปรียบเทียบไม่ได้ เพื่อไม่สรุปจากข้อมูลที่ขาด
12. ในฐานะผู้ใช้ ฉันต้องการทราบว่า route ที่แสดงไม่รับประกันเส้นทางของทุกปลายทางหรือ connection เดิม เพื่อเข้าใจขอบเขตจริง
13. ในฐานะผู้ใช้ ฉันต้องการเห็นสถานะ Auto Failover และเส้นสำรองบน Dashboard เพื่อรู้ว่าระบบกำลังทำอะไร
14. ในฐานะผู้ใช้ ฉันต้องการดูเหตุการณ์ล่าสุด 2–3 รายการเรียงตามเวลา เพื่อเห็นสิ่งที่เพิ่งเกิดขึ้น
15. ในฐานะผู้ใช้ ฉันต้องการหน้าเหตุการณ์ทั้งหมดพร้อม empty state เพื่อดูประวัติ session เมื่อมีหรือไม่มีข้อมูล
16. ในฐานะผู้ใช้ ฉันต้องการคำอธิบายว่าประวัติเก็บเฉพาะ session เพื่อไม่คิดว่าข้อมูลถูกเก็บถาวร
17. ในฐานะผู้ใช้ ฉันต้องการเริ่มและหยุด monitoring อย่างชัดเจน เพื่อควบคุมการเก็บตัวอย่าง
18. ในฐานะผู้ใช้ ฉันต้องการเห็นสถานะ Network Agent และเริ่มใหม่เมื่อเหมาะสม เพื่อแก้ปัญหาเมื่อ Agent ไม่พร้อม
19. ในฐานะผู้ใช้ ฉันต้องการเลือกคู่ adapter ที่จะแสดง เพื่อเทียบ interface ที่ใช้งานจริง
20. ในฐานะผู้ใช้ ฉันต้องการเข้าถึง adapter อื่นรวมถึง system/virtual interfaces เพื่อไม่สูญเสียความสามารถเดิม
21. ในฐานะผู้ใช้ ฉันต้องการให้แอปแนะนำคู่ Wi-Fi/Ethernet ครั้งแรก เพื่อเริ่มต้นได้ง่าย
22. ในฐานะผู้ใช้ ฉันต้องการข้ามการเลือกคู่หรือเข้าต่อเมื่อมีเพียงเส้นเดียว เพื่อไม่ถูกบล็อกจากการใช้แอป
23. ในฐานะผู้ใช้ ฉันต้องการให้การเลือกคู่ไม่เริ่ม monitoring หรือเปลี่ยน route เอง เพื่อควบคุมผลกระทบ
24. ในฐานะผู้ใช้ ฉันต้องการเลือกมุมมองสรุปหรือละเอียดครั้งแรก และข้ามได้ เพื่อเลือกระดับข้อมูลที่เหมาะกับตัวเอง
25. ในฐานะผู้ใช้ ฉันต้องการให้ข้ามแล้วเริ่มแบบสรุป และเปลี่ยนภายหลังใน Settings เพื่อไม่ต้องตอบ onboarding ซ้ำ
26. ในฐานะผู้ใช้ ฉันต้องการให้แบบละเอียดเพิ่ม latency และ packet loss บนโครงเดิม เพื่อไม่ต้องจำตำแหน่งใหม่
27. ในฐานะผู้ใช้ ฉันต้องการ sidebar แนวตั้งแบบไอคอนและชื่อสั้น พร้อม Settings ล่างสุด เพื่อประหยัดพื้นที่โดยยังรู้ว่าปุ่มพาไปไหน
28. ในฐานะผู้ใช้ ฉันต้องการหน้า ภาพรวม เส้นทาง วินิจฉัย เหตุการณ์ และตั้งค่า เพื่อแยกงานตามเป้าหมาย
29. ในฐานะผู้ใช้ ฉันต้องการสลับ Dark/Light ด้วยปุ่มไอคอนที่มีชื่อสำหรับ accessibility เพื่อเปลี่ยนธีมได้สะดวก
30. ในฐานะผู้ใช้ ฉันต้องการให้ธีมที่เลือกคงอยู่ และทราบเมื่อบันทึกไม่สำเร็จ เพื่อไม่เข้าใจผิดว่าค่าถูกจำแล้ว
31. ในฐานะผู้ใช้ ฉันต้องการดูและเปลี่ยน Manual route จากหน้าเส้นทาง เพื่อสั่งงานโดยเห็นบริบทครบ
32. ในฐานะผู้ใช้ ฉันต้องการตรวจผลกระทบและยืนยันก่อนเปลี่ยน route เพื่อไม่สั่งงานผิดโดยไม่ตั้งใจ
33. ในฐานะผู้ใช้ ฉันต้องการเห็น pending และ recovery ของ Manual route เพื่อคืนค่าเดิมได้เมื่อขั้นตอนค้าง
34. ในฐานะผู้ใช้ ฉันต้องการตั้งเส้นหลักและสำรองสำหรับ Auto Failover ในหน้าเดียวกัน เพื่อเข้าใจความสัมพันธ์ของสองเส้น
35. ในฐานะผู้ใช้ ฉันต้องการเห็นเหตุผลเมื่อเปิด Auto ไม่ได้ เพื่อแก้เงื่อนไขก่อนลองใหม่
36. ในฐานะผู้ใช้ ฉันต้องการเห็น arming, switching, preferred, backup, paused, stopping และ recovery พร้อมเหตุผลเมื่อมี เพื่อไม่เข้าใจว่าเปิดแล้วพร้อมทันที
37. ในฐานะผู้ใช้ ฉันต้องการให้ Manual route ถูกล็อกขณะ Auto ทำงานหรือรอ recovery เพื่อป้องกันคำสั่งชนกัน
38. ในฐานะผู้ใช้ ฉันต้องการให้การหยุด monitoring จัดการ Auto และตรวจการคืนค่าก่อน เพื่อไม่ทิ้งการตั้งค่าค้าง
39. ในฐานะผู้ใช้ ฉันต้องการเห็นเมื่อคืนค่าไม่สำเร็จและทางกู้ที่ระบบอนุญาต เพื่อไม่เชื่อว่าคืนค่าเสร็จแล้ว
40. ในฐานะผู้ใช้ ฉันต้องการดู cooldown และเหตุการณ์ Auto ที่มีข้อมูลจริงในรายละเอียด เพื่อเข้าใจเหตุผลที่ยังไม่สลับ
41. ในฐานะผู้ใช้ ฉันต้องการตรวจ Gateway, DNS, Internet และ packet loss ราย adapter เพื่อวินิจฉัยแยกเส้น
42. ในฐานะผู้ใช้ ฉันต้องการทราบว่า HTTPS latency และ gateway packet loss วัดอะไร เพื่อไม่ตีความเป็นผลวัดทั้ง Internet
43. ในฐานะผู้ใช้ ฉันต้องการตรวจ Portal DNS แยกผลกฎ, DNS, Portal และ Internet เพื่อไม่เอาผลตรวจหนึ่งไปแทนอีกผล
44. ในฐานะผู้ใช้ ฉันต้องการเห็นผล stale, unknown, conflict หรือ unavailable เพื่อไม่เชื่อข้อมูลที่หมดอายุ
45. ในฐานะผู้ใช้ ฉันต้องการเพิ่ม แก้ไข ลบ เปิด ปิด และกู้ Portal DNS profile ตามสิทธิ์และ contract ที่มี เพื่อจัดการเครือข่ายที่อนุญาต
46. ในฐานะผู้ใช้ ฉันต้องการเลือก DNS จาก DHCP และระบุ AP ที่ถูกต้องไม่ซ้ำ เพื่อไม่ส่ง profile ที่ใช้ไม่ได้
47. ในฐานะผู้ใช้ ฉันต้องการเห็นข้อจำกัดหรือข้อผิดพลาดเรื่อง protected install, busy, UAC และสถานะหลังคำสั่ง เพื่อรู้ว่าต้องทำอะไรต่อ
48. ในฐานะผู้ใช้ ฉันต้องการเห็น hosts migration เฉพาะเมื่อเกี่ยวข้องใน Portal DNS เพื่อจัดการรายการทดลองโดยไม่เพิ่มความรกให้คนอื่น
49. ในฐานะผู้ใช้ ฉันต้องการอ่านผลกระทบและรายละเอียดเทคนิคก่อนย้าย hosts เพื่อยืนยันโดยเข้าใจขั้นตอน
50. ในฐานะผู้ใช้ ฉันต้องการลองล็อกอินเองและยืนยันภายใน 15 นาที หรือเลือกคืนรายการเดิม เพื่อควบคุมผลการย้าย
51. ในฐานะผู้ใช้ ฉันต้องการกลับไปเห็นสถานะรอหลังเปลี่ยนหน้า เพื่อดำเนินการต่อโดยไม่สั่งคืนค่าเงียบ ๆ
52. ในฐานะผู้ใช้ ฉันต้องการเห็น rollback failure ค้างพร้อมทางตรวจและลองคืน เพื่อไม่คิดว่ากู้สำเร็จแล้ว
53. ในฐานะผู้ใช้ ฉันต้องการให้รายการ hosts ที่ระบุไม่ได้หรือ conflict หยุดขั้นตอน เพื่อไม่ให้ระบบบังคับแก้รายการที่ไม่แน่ใจ
54. ในฐานะผู้ใช้ keyboard หรือ screen reader ฉันต้องการชื่อ control, focus ที่มองเห็นและลำดับการใช้งานที่ถูกต้อง เพื่อใช้งานได้ครบ
55. ในฐานะผู้ใช้ที่ตั้ง reduced motion ฉันต้องการเห็นสถานะเปลี่ยนโดยไม่ถูกบังคับให้ดู animation เพื่อใช้งานได้สบาย
56. ในฐานะผู้ใช้หน้าต่างขนาดต่าง ๆ ฉันต้องการให้เนื้อหาและ control อ่านได้โดยไม่ถูกตัด เพื่อใช้แอปบน Windows display scaling ต่างกัน
57. ในฐานะผู้พัฒนา ฉันต้องการทดสอบพฤติกรรม UI กับ backend จำลองผ่าน bridge เพื่อจำลอง failure โดยไม่เปลี่ยนค่าระบบจริง
58. ในฐานะผู้ใช้ ฉันต้องการให้ข้อมูลตัวอย่างอยู่เฉพาะ prototype และ test fixture เพื่อไม่เห็นข้อมูลปลอมเหมือนข้อมูลจริงในแอป

## Implementation Decisions

- UI ใหม่ใช้ app shell แบบ sidebar แนวตั้งพร้อมไอคอนและชื่อสั้น มี Settings ล่างสุด; theme switch เป็น icon button ที่มี accessible name และ tooltip. ห้าพื้นที่หลักเป็น Dashboard, Routing, Diagnostics, Events และ Settings. หน้ารองยังอาจปรับการแบ่งพื้นที่ตามข้อมูลจริง โดยต้องรักษาทางเข้าถึงความสามารถเดิม
- โทน B เป็น visual direction: neutral dark surfaces, white text, blue accent, hierarchy ชัดและ compact พอดีกับ desktop; มี Light theme ด้วย. ใช้ Noto Sans Thai Looped และ Plus Jakarta Sans ที่ bundle ในแอปเป็น baseline; ห้ามนำสีแนะนำจากเครื่องมือหรือ Discord website ไปอ้างเป็นค่า GO Fast ที่ตรวจพบ
- เริ่มแสดง UI ตาม theme ที่ผู้ใช้บันทึก หรือ Windows หากยังไม่มีค่า; คงพฤติกรรมสลับธีมโดยไม่ remount monitoring/session และแจ้งเมื่อบันทึกไม่ได้. Dark เป็นธีมหลักในการออกแบบ ไม่ใช่บังคับ override preference ของระบบ
- Onboarding ครั้งแรกมีขั้นเลือกมุมมองและขั้นแนะนำคู่ network แยกกัน ย้อนกลับและข้ามได้; ข้ามเลือกมุมมองใช้ summary. คู่ที่เสนอเป็นข้อมูล discovery ไม่ทำให้ monitoring เริ่มหรือ route เปลี่ยนเอง; ให้เข้าแอปได้หากค้นหาไม่พบหรือมีเพียงหนึ่งเส้น และเปลี่ยน preference ใน Settings ได้
- เก็บ preference ของมุมมองและคู่ adapter อย่างเหมาะสมใน storage ของแอป พร้อมจัดการค่าเสีย, adapter หาย, การย้ายจากผู้ใช้เดิม และบันทึกไม่สำเร็จ. คู่ที่แสดงเป็น preference ของ UI ไม่ใช่คำสั่ง route; รายการ monitoring เป็นคนละแนวคิดและต้องรักษาข้อจำกัดที่ระบบมี. ห้ามเปลี่ยน selection ของ monitoring ที่กำลังทำงานหรือ Auto ล็อกโดยเงียบ ๆ; อธิบายว่าต้องหยุด session ก่อนหากต้องเปลี่ยนรายการที่ติดตาม
- Dashboard มีการ์ด Wi-Fi/Ethernet ตำแหน่งคงที่, traffic/health สรุป, route/failover และเหตุการณ์ล่าสุด 2–3 รายการเรียงเวลา. ผู้ใช้สั่งเปลี่ยน route จากหน้า Routing เท่านั้น; Dashboard มีทางไปหน้ารายละเอียด
- ใช้สถานะเดียวกันข้ามหน้าสำหรับ monitoring, Agent, route, Auto, Portal และ hosts; แยก desired/preferred, Auto targetId และ authoritative winnerId. หากไม่มี target หรืออ่าน winner ไม่ได้แสดงยังเปรียบเทียบไม่ได้; ห้ามสร้าง target จาก winner. ตรวจ route contract จริงก่อนเชื่อม UI และไม่อ้าง route สำหรับทุกปลายทาง
- เส้นหลักและสำรองของ Auto ต้องเป็น adapter ที่เลือกได้ตามระบบจริง: physical, connected, มี IPv4/default route ที่เกี่ยวข้อง, monitoring ทั้งคู่, ไม่มี pending/Auto session และ winner อยู่ในคู่. แสดงเหตุผลตามผลจาก main/Helper; UI ไม่สร้างผลตรวจหรือ policy เอง
- Auto แสดง phase/reason จาก contract รวม arming, switching, preferred, backup, paused, stopping, recovery; แสดง target/winner และ cooldown เฉพาะที่ข้อมูลมี. Unknown, local error, stale และข้อมูลผิด session/source/route ต้องไม่กลายเป็น network failure หรือ success. Manual route/restore ถูกล็อกขณะ Auto ล็อก; การหยุด monitoring ต้องหยุด Auto และตรวจการคืนค่าก่อน หากยัง recovery ห้ามรายงานว่าหยุดติดตามแล้ว
- แสดง pending/recovery รวมกรณี state invalid, denied, timeout, Helper unavailable และ authoritative status อ่านไม่ได้. ห้ามบอกว่าคืนค่าหรือสลับสำเร็จเพียงเพราะสั่งงานแล้ว; แสดงผลจาก status หลังตรวจ. UAC เป็นของ Helper และต้องบอกผลกระทบก่อนยืนยัน
- Diagnostics ต้องคง bound probes และการตรวจ route/source ต่อ interface; ห้าม fallback เป็น request ที่ไม่ bind. HTTPS latency ไม่ใช่ ICMP RTT, packet loss วัด gateway และ local errors ไม่ถูกนับเป็น packet loss; Mbps คือ interface traffic ไม่ใช่ speed test หรือ bandwidth รวม
- Portal DNS แสดง observation, DNS evidence, Portal evidence, Internet health และ rule/profile status แยกกัน รวม unknown/stale/unavailable และ Wi-Fi เปลี่ยนระหว่างตรวจ. ใช้ DNS ที่ตรวจจาก DHCP/ค่าที่อนุญาตตาม contract; AP เป็น MAC ที่ถูกต้อง ไม่ซ้ำ ไม่เกิน 16 รายการ. สร้าง/แก้/ลบ/เปิด/ปิด/recover ผ่าน bridge/Helper พร้อม busy, protected install, cancel, timeout และการอ่าน status หลังสั่งงาน
- hosts migration แสดงเป็นการ์ดใน Portal DNS เฉพาะ candidate หรือสถานะที่เกี่ยวข้อง; อธิบายสั้นและเปิดรายละเอียดเทคนิคได้. ก่อนเริ่มต้องยืนยัน ownership และ active profile ตาม contract; conflict หยุด ไม่มี force. เมื่อ awaiting-login ให้ผู้ใช้ลองเองและยืนยันผ่าน หรือสั่งคืนเมื่อไม่ผ่าน; เปลี่ยนหน้าไม่สั่ง rollback. แสดงว่าให้ยืนยันภายใน 15 นาที และระบบพยายามคืนเมื่อ Helper ทำงานครั้งถัดไปหากหมดเวลา; ไม่มี countdown จาก API ที่ยังไม่ส่ง deadline. Rollback failure แสดงค้างพร้อมทางลองคืนและตรวจข้อมูล
- Event log ยึด session เดิม: ล่าสุดก่อน สูงสุดตามระบบ, Stop คงประวัติ, Start ใหม่ที่สำเร็จล้างประวัติ, ปิดแอปหรือ restart Agent รีเซ็ต; ไม่มีประวัติถาวรหรือ export ใน scope นี้
- รักษา Electron security boundary: renderer ไม่ใช้ Node integration หรือสิทธิ์ Admin; IPC ตรวจ input ผ่าน preload bridge และ privileged operations อยู่ใน Helper ที่ระบบใช้อยู่ ห้ามย้าย policy หรือผล probe ไปเชื่อข้อมูลจาก renderer
- Prototype เป็นหลักฐานทิศทางการออกแบบและข้อมูลตัวอย่าง ไม่ใช่ implementation สำหรับ promote ตรง ๆ; แอปจริงต้องไม่มีตัวควบคุม mock/scenario หรือข้อมูลตัวอย่างในหน้าผู้ใช้. Prototype ปัจจุบันยังเป็นไฟล์ local ที่ไม่ได้ commit; issue นี้มีคำตัดสินใจครบในตัว และต้องจัดเก็บ/อ้างอิง prototype ให้ผู้ทำงานเข้าถึงได้ก่อนยึดรายละเอียดภาพที่ไม่ได้เขียนใน issue

## Testing Decisions

- ใช้ seam หลักที่หน้าจอ UI ผ่าน preload bridge/backend จำลอง: ทดสอบพฤติกรรมที่ผู้ใช้เห็นและสั่งได้ ไม่ผูกกับชื่อ component ภายในหรือ implementation detail. ใช้ fixture/mock UI ของ monitoring, route และ Auto ที่มีอยู่ รวมทั้งตรวจผล calls ที่ boundary เมื่อสำคัญต่อความปลอดภัย
- ตรวจ onboarding, skip, preference persistence/failure, navigation, theme, keyboard/focus, reduced motion, adapter หาย/หลายตัว, monitoring lifecycle, Agent unavailable, empty/stale/unknown และการคง session ขณะเปลี่ยนหน้า/ธีม
- ตรวจ route/Auto ข้ามหน้า: authoritative winner/target, mismatch/unknown, preconditions, arming/switching/verification, Manual lock, stop/restore/recovery, invalid pending, UAC denied/timeout, readback failure และการหยุด monitoring เมื่อคืนค่าไม่ครบ
- ตรวจ Portal DNS/hosts: observation/evidence แยกกันและ stale, invalid/duplicate AP, DNS ไม่อยู่ใน DHCP, Wi-Fi เปลี่ยนระหว่างตรวจ, profile CRUD, protected install/busy/UAC failures, conflict, awaiting-login, rollback failure, timeout และกลับมาหลังเปลี่ยนหน้า. ใช้ fixture/pure tests ของ Portal evidence และ transaction ที่มีอยู่สำหรับ policy/domain ที่ UI test เพียงอย่างเดียวพิสูจน์ไม่ได้
- ใช้ automated accessibility checks เป็นส่วนหนึ่งของการตรวจทั้งสองธีมและสถานะสำคัญ พร้อม keyboard, focus/dialog, label, non-color state, contrast ของคู่สีจริง, chart text alternative และ reduced motion; เสริม manual screen-reader และ Windows display scaling/ขนาดหน้าต่าง โดยไม่ถือว่า axe ผ่านแปลว่า accessibility ครบ
- รัน typecheck, lint, Node tests และ UI checks ที่เกี่ยวข้องกับการเปลี่ยนแปลง; ใช้ unit tests เฉพาะ logic/policy ที่มีพฤติกรรมใหม่และมีเหตุผล ไม่ทดสอบเพียงสำเนา implementation. ใช้ regression ของ Agent/Helper/probe ตามขอบเขตที่แตะ
- การทดสอบจริงที่เปลี่ยน Interface Metric หรือ Firewall ต้องขอผู้ใช้อนุญาตเป็นรายรอบและคืนค่าเดิม; การทดสอบจริงที่แตะ hosts/NRPT/task ต้องขออนุญาตตามแนวทางโครงการ และก่อนเปิดทุก UAC ต้องถาม “พร้อมกดไหม” แยกแต่ละครั้ง พร้อมบอกขั้นตอนและให้กด Yes/No. Mock tests ไม่อนุญาตให้เปลี่ยนค่าเหล่านี้

## Out of Scope

- การรวม bandwidth, bonding หรือรับประกัน connection เดิมย้ายเส้นแบบบริการภายนอก; per-app routing หรือ network feature ใหม่ที่ยังไม่ได้ออกแบบ/อนุมัติ
- การเปลี่ยน policy, probe binding/security boundary หรือ privilege model เพียงเพื่อให้ UI ใหม่ดูง่ายขึ้น
- การเพิ่มประวัติ event ถาวร/export, backend/server ภายนอก หรือ login ในแอป
- การเปลี่ยนหรือลบ hosts migration โดยไม่มีแผนรองรับสถานะค้าง; การสร้าง UAC หรือทดสอบ network แบบ elevated โดยยังไม่ได้รับอนุญาตและความพร้อม
- การบังคับใช้ library, state manager, custom titlebar หรือการรื้อ main/Agent/Helper ตาม blueprint โดยยังไม่มีเหตุผลและการออกแบบแยก; prototype ไม่ใช่ production code

## Further Notes

- งานนี้เป็น UI overhaul หลายช่วง; issue นี้เป็น spec ต้นทาง ไม่ใช่คำสั่งให้ทำทุกส่วนใน PR เดียว. แบ่งงานภายหลังโดยกำหนด dependency และ acceptance criteria ให้ส่งมอบแนวตั้งที่ทดสอบได้
- Source of truth สำหรับพฤติกรรมที่มีอยู่คือ contract และ design ที่ commit แล้ว เช่น [Auto Failover design](https://github.com/iE4rthDEV/twinether/blob/5a1d25a9b5c833336704dfa7f810485bb9e3e57d/docs/design/m9-design-th.md), [Portal DNS design](https://github.com/iE4rthDEV/twinether/blob/5a1d25a9b5c833336704dfa7f810485bb9e3e57d/docs/design/portal-dns-design-th.md) และ [project README](https://github.com/iE4rthDEV/twinether/blob/5a1d25a9b5c833336704dfa7f810485bb9e3e57d/README.md). เมื่อ proposal กับ implementation ขัดกัน ให้แยกสิ่งที่มีจริง/ข้อเสนอ/สิ่งที่ต้องพัฒนาและทดสอบ
- Prototype, Discord extraction และ mapping ใน working tree ยังไม่ใช่แหล่ง public/committed; Discord evidence จำกัดเฉพาะ public website asset ที่สกัด ไม่ใช่ข้อยืนยัน token ของ Discord client. ห้ามใช้ข้อมูลจำลองเป็นผลตรวจจริง
