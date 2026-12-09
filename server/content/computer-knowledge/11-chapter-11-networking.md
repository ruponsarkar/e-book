# Chapter 11 — Networking / অধ্যায় ১১ — নেটৱৰ্কিং

*Facts checked: 19 November 2026 · Level: Moderate (ADRE Grade III graduate, SSC Tier 2) · Sources in 11.3*\
*তথ্য পৰীক্ষা: ১৯ নৱেম্বৰ ২০২৬*

## 11.1 Revision notes / পুনৰালোচনাৰ টোকা

| Type / প্ৰকাৰ | Area / পৰিসৰ | Example / উদাহৰণ |
| --- | --- | --- |
| PAN | A few metres around a person | Bluetooth earphones |
| LAN | One building or campus | Office or school lab |
| MAN | A city | City cable network |
| WAN | Country or world | The internet |

**Topologies / টপ'লজি:** **bus** (one main cable), **star** (all to a central hub/switch — most common), **ring** (closed loop), **mesh** (every node linked to others), **tree** (hierarchy of stars).

**Devices / ডিভাইচ:** **hub** (sends data to all ports), **switch** (sends only to the right device), **router** (connects different networks, chooses the path), **modem** (modulator–demodulator: digital ↔ analog signal), **NIC** (network card; has a 48-bit **MAC address**), **repeater** (boosts signals), **gateway**.

**Models / মডেল:** **OSI** has **7 layers** (Physical, Data Link, Network, Transport, Session, Presentation, Application). The internet runs on **TCP/IP**.\
**Media:** twisted pair, coaxial cable, **optical fibre** (light signals, fastest), wireless (Wi-Fi, Bluetooth).

## 11.2 Question bank / প্ৰশ্নৰ ভঁৰাল

**Instructions:** Each question has four options; choose the one correct answer. The answer and a short explanation follow each question. All 29 questions are **\[Practice\]** questions.\
**নিৰ্দেশনা:** প্ৰতিটো প্ৰশ্নৰ চাৰিটা বিকল্প আছে; শুদ্ধ উত্তৰটো বাছি উলিওৱা। প্ৰতিটো প্ৰশ্নৰ পিছত উত্তৰ আৰু চমু ব্যাখ্যা দিয়া হৈছে। আটাইকেইটা (২৯টা) প্ৰশ্ন **\[অনুশীলনী\]** প্ৰশ্ন।

**1.** A network covering a single building or campus is a:\
এটা ঘৰ বা চৌহদ সামৰা নেটৱৰ্কক কি বোলে?\
(A) WAN / ৱেন (WAN)\
(B) LAN / লেন (LAN)\
(C) MAN / মেন (MAN)\
(D) PAN / পেন (PAN)\
**Answer / উত্তৰ: (B) LAN / লেন (LAN)**\
Explanation: LAN = Local Area Network. [C1]\
ব্যাখ্যা: LAN = Local Area Network।\
*B7-C11-0001 · Network types · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**2.** The internet is the largest example of a:\
ইণ্টাৰনেট কিহৰ আটাইতকৈ ডাঙৰ উদাহৰণ?\
(A) LAN\
(B) WAN\
(C) PAN\
(D) MAN\
**Answer / উত্তৰ: (B) WAN**\
Explanation: A Wide Area Network spans countries and continents. [C1]\
ব্যাখ্যা: ৱাইড এৰিয়া নেটৱৰ্কে দেশ আৰু মহাদেশ সামৰে।\
*B7-C11-0002 · Network types · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**3.** Connecting a phone to wireless earphones with Bluetooth forms a:\
ব্লুটুথেৰে ফোনক বেতাঁৰ ইয়াৰফোনৰ সৈতে সংযোগ কৰিলে কি নেটৱৰ্ক হয়?\
(A) LAN\
(B) WAN\
(C) MAN\
(D) PAN\
**Answer / উত্তৰ: (D) PAN**\
Explanation: PAN = Personal Area Network, a few metres around a person. [C1]\
ব্যাখ্যা: PAN = Personal Area Network, ব্যক্তিৰ চাৰিওফালে কেইমিটাৰমান।\
*B7-C11-0003 · Network types · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**4.** In which topology are all computers connected to a central device?\
কোন টপ'লজিত সকলো কম্পিউটাৰ এটা কেন্দ্ৰীয় ডিভাইচৰ সৈতে সংযুক্ত?\
(A) Bus / বাছ\
(B) Ring / ৰিং\
(C) Mesh / মেশ্ব\
(D) Star / ষ্টাৰ\
**Answer / উত্তৰ: (D) Star / ষ্টাৰ**\
Explanation: In star topology every node connects to a hub or switch. [C1]\
ব্যাখ্যা: ষ্টাৰ টপ'লজিত প্ৰতিটো ন'ড হাব বা চুইচৰ সৈতে সংযুক্ত।\
*B7-C11-0004 · Topologies · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**5.** In which topology does each device connect to exactly two neighbours, forming a loop?\
কোন টপ'লজিত প্ৰতিটো ডিভাইচ দুটা চুবুৰীয়াৰ সৈতে সংযুক্ত হৈ এটা বৃত্ত গঠন কৰে?\
(A) Ring / ৰিং\
(B) Star / ষ্টাৰ\
(C) Bus / বাছ\
(D) Tree / ট্ৰী\
**Answer / উত্তৰ: (A) Ring / ৰিং**\
Explanation: Data travels around the ring from node to node. [C1]\
ব্যাখ্যা: তথ্য ৰিঙৰ চাৰিওফালে ন'ডৰ পৰা ন'ডলৈ যায়।\
*B7-C11-0005 · Topologies · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**6.** A device that connects different networks and chooses the best path for data is a:\
বেলেগ বেলেগ নেটৱৰ্ক সংযোগ কৰি তথ্যৰ বাবে উত্তম পথ বাছি লোৱা ডিভাইচ কোনটো?\
(A) Hub / হাব\
(B) Repeater / ৰিপিটাৰ\
(C) Router / ৰাউটাৰ\
(D) Keyboard / কীব'ৰ্ড\
**Answer / উত্তৰ: (C) Router / ৰাউটাৰ**\
Explanation: Routers direct data between networks, such as a home network and the internet. [C1]\
ব্যাখ্যা: ৰাউটাৰে ঘৰৰ নেটৱৰ্ক আৰু ইণ্টাৰনেটৰ দৰে নেটৱৰ্কৰ মাজত তথ্য পঠায়।\
*B7-C11-0006 · Devices · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**7.** MODEM stands for:\
MODEM-ৰ সম্পূৰ্ণ ৰূপ কি?\
(A) Mode Emulator\
(B) Modern Device Manager\
(C) Monitor–Device Modulator\
(D) Modulator–Demodulator\
**Answer / উত্তৰ: (D) Modulator–Demodulator**\
Explanation: A modem converts digital signals to analog and back. [C1]\
ব্যাখ্যা: মডেমে ডিজিটেল সংকেতক এনালগলৈ আৰু ওলোটাকৈ ৰূপান্তৰ কৰে।\
*B7-C11-0007 · Devices · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**8.** A switch is better than a hub because a switch:\
হাবতকৈ চুইচ কিয় ভাল?\
(A) Sends data to every port / সকলো প'ৰ্টলৈ তথ্য পঠায়\
(B) Works without electricity / বিদ্যুৎ নোহোৱাকৈ চলে\
(C) Sends data only to the intended device / কেৱল লক্ষিত ডিভাইচলৈ তথ্য পঠায়\
(D) Connects only two computers / কেৱল দুটা কম্পিউটাৰ সংযোগ কৰে\
**Answer / উত্তৰ: (C) Sends data only to the intended device / কেৱল লক্ষিত ডিভাইচলৈ তথ্য পঠায়**\
Explanation: A hub broadcasts to all ports, causing extra traffic. [C1]\
ব্যাখ্যা: হাবে সকলো প'ৰ্টলৈ পঠায়, যাৰ ফলত অতিৰিক্ত ট্ৰেফিক হয়।\
*B7-C11-0008 · Devices · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**9.** How many layers does the OSI model have?\
OSI মডেলত কেইটা স্তৰ আছে?\
(A) 4 / ৪\
(B) 5 / ৫\
(C) 7 / ৭\
(D) 9 / ৯\
**Answer / উত্তৰ: (C) 7 / ৭**\
Explanation: Physical, Data Link, Network, Transport, Session, Presentation, Application. [C1]\
ব্যাখ্যা: Physical, Data Link, Network, Transport, Session, Presentation, Application।\
*B7-C11-0009 · OSI model · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**10.** The lowest layer of the OSI model is the:\
OSI মডেলৰ আটাইতকৈ তলৰ স্তৰ কোনটো?\
(A) Physical layer / ফিজিকেল স্তৰ\
(B) Application layer / এপ্লিকেচন স্তৰ\
(C) Network layer / নেটৱৰ্ক স্তৰ\
(D) Session layer / চেছন স্তৰ\
**Answer / উত্তৰ: (A) Physical layer / ফিজিকেল স্তৰ**\
Explanation: Layer 1 (Physical) deals with cables and signals; layer 7 is Application. [C1]\
ব্যাখ্যা: স্তৰ ১ (Physical)-এ কেবল আৰু সংকেত চম্ভালে; স্তৰ ৭ Application।\
*B7-C11-0010 · OSI model · Hard · ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**11.** A MAC address is:\
MAC ঠিকনা কি?\
(A) A 48-bit hardware address of a network card / নেটৱৰ্ক কাৰ্ডৰ ৪৮-বিটৰ হাৰ্ডৱেৰ ঠিকনা\
(B) A website address / ৱেবছাইটৰ ঠিকনা\
(C) An email address / ইমেইল ঠিকনা\
(D) The address of an Apple computer only / কেৱল এপল কম্পিউটাৰৰ ঠিকনা\
**Answer / উত্তৰ: (A) A 48-bit hardware address of a network card / নেটৱৰ্ক কাৰ্ডৰ ৪৮-বিটৰ হাৰ্ডৱেৰ ঠিকনা**\
Explanation: MAC = Media Access Control; it is fixed in the NIC. [C1]\
ব্যাখ্যা: MAC = Media Access Control; ই NIC-ত নিৰ্দিষ্ট থাকে।\
*B7-C11-0011 · Addresses · Hard · ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**12.** The fastest transmission medium among these is:\
তলৰ কোনটো আটাইতকৈ দ্ৰুত সংযোগ মাধ্যম?\
(A) Optical fibre / অপ্টিকেল ফাইবাৰ\
(B) Twisted-pair cable / টুইষ্টেড-পেয়াৰ কেবল\
(C) Coaxial cable / কোএক্সিয়েল কেবল\
(D) Telephone wire / টেলিফোনৰ তাঁৰ\
**Answer / উত্তৰ: (A) Optical fibre / অপ্টিকেল ফাইবাৰ**\
Explanation: Optical fibre carries data as light pulses. [C1]\
ব্যাখ্যা: অপ্টিকেল ফাইবাৰে পোহৰৰ স্পন্দন হিচাপে তথ্য কঢ়িয়ায়।\
*B7-C11-0012 · Media · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**13.** The basic set of protocols on which the internet works is:\
ইণ্টাৰনেট কোন মূল প্ৰ'ট'কল গোটৰ ওপৰত চলে?\
(A) OSI only / কেৱল OSI\
(B) HTML/CSS\
(C) TCP/IP\
(D) USB\
**Answer / উত্তৰ: (C) TCP/IP**\
Explanation: TCP/IP = Transmission Control Protocol / Internet Protocol. [C1]\
ব্যাখ্যা: TCP/IP = Transmission Control Protocol / Internet Protocol।\
*B7-C11-0013 · Protocols · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**14.** A device that boosts a weak signal so it can travel further is a:\
দুৰ্বল সংকেতক শক্তিশালী কৰি আগলৈ পঠোৱা ডিভাইচ কোনটো?\
(A) Router / ৰাউটাৰ\
(B) Modem / মডেম\
(C) Bridge / ব্ৰীজ\
(D) Repeater / ৰিপিটাৰ\
**Answer / উত্তৰ: (D) Repeater / ৰিপিটাৰ**\
Explanation: Repeaters regenerate signals over long cables. [C1]\
ব্যাখ্যা: দীঘল কেবলত ৰিপিটাৰে সংকেত পুনৰ শক্তিশালী কৰে।\
*B7-C11-0014 · Devices · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

<!-- supplement-2026-12 -->
### A. More practice / অধিক অনুশীলন

**15.** A network that covers a city is a:\
এখন চহৰ সামৰা নেটৱৰ্কক কি বোলা হয়?\
(A) MAN / এম.এ.এন. (MAN)\
(B) LAN / এল.এ.এন. (LAN)\
(C) PAN / পি.এ.এন. (PAN)\
(D) SAN / এছ.এ.এন. (SAN)\
**Answer / উত্তৰ: (A) MAN / এম.এ.এন. (MAN)**\
Explanation: MAN stands for Metropolitan Area Network. [X1]\
ব্যাখ্যা: এম.এ.এন.ৰ সম্পূৰ্ণ ৰূপ মেট্ৰ'পলিটান এৰিয়া নেটৱৰ্ক।\
*B7-C11-0015 · Network types · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**16.** In which topology are all devices connected to a single main cable?\
কোন ট'প'লজীত সকলো ডিভাইচ এডাল মূল কেবলৰ সৈতে সংযুক্ত থাকে?\
(A) Star / ষ্টাৰ\
(B) Ring / ৰিং\
(C) Bus / বাছ\
(D) Mesh / মেশ্ব\
**Answer / উত্তৰ: (C) Bus / বাছ**\
Explanation: If the main cable fails, the whole network stops. [X1]\
ব্যাখ্যা: মূল কেবল বিকল হ'লে গোটেই নেটৱৰ্ক বন্ধ হয়।\
*B7-C11-0016 · Topology · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**17.** In which topology is every device connected to every other device?\
কোন ট'প'লজীত প্ৰতিটো ডিভাইচ আন সকলো ডিভাইচৰ সৈতে সংযুক্ত?\
(A) Bus / বাছ\
(B) Star / ষ্টাৰ\
(C) Mesh / মেশ্ব\
(D) Tree / ট্ৰি\
**Answer / উত্তৰ: (C) Mesh / মেশ্ব**\
Explanation: It is very reliable but needs a lot of cabling. [X1]\
ব্যাখ্যা: ই অতি নিৰ্ভৰযোগ্য, কিন্তু বহুত কেবলৰ প্ৰয়োজন।\
*B7-C11-0017 · Topology · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**18.** A topology with a hierarchy of star networks joined to a main line is a:\
মূল ৰেখাৰ সৈতে যুক্ত ষ্টাৰ নেটৱৰ্কৰ স্তৰবিন্যাস থকা ট'প'লজী কোনটো?\
(A) Ring topology / ৰিং ট'প'লজী\
(B) Tree topology / ট্ৰি ট'প'লজী\
(C) Mesh topology / মেশ্ব ট'প'লজী\
(D) Point-to-point / পইণ্ট-টু-পইণ্ট\
**Answer / উত্তৰ: (B) Tree topology / ট্ৰি ট'প'লজী**\
Explanation: It combines bus and star features. [X1]\
ব্যাখ্যা: ই বাছ আৰু ষ্টাৰৰ বৈশিষ্ট্য একত্ৰিত কৰে।\
*B7-C11-0018 · Topology · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**19.** A device that connects networks using different protocols is a:\
বেলেগ বেলেগ প্ৰ'ট'কল ব্যৱহাৰ কৰা নেটৱৰ্ক সংযোগ কৰা ডিভাইচটো কি?\
(A) Hub / হাব\
(B) Gateway / গেটৱে\
(C) Repeater / ৰিপিটাৰ\
(D) Cable / কেবল\
**Answer / উত্তৰ: (B) Gateway / গেটৱে**\
Explanation: It translates between the protocols. [X1]\
ব্যাখ্যা: ই প্ৰ'ট'কলবোৰৰ মাজত অনুবাদ কৰে।\
*B7-C11-0019 · Devices · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**20.** A device that joins two segments of the same LAN and filters traffic between them is a:\
একেটা লেনৰ দুটা অংশ সংযোগ কৰি সেইবোৰৰ মাজৰ ডাটা ছাঁকি দিয়া ডিভাইচটো কি?\
(A) Modem / মডেম\
(B) Gateway / গেটৱে\
(C) Printer / প্ৰিণ্টাৰ\
(D) Bridge / ব্ৰিজ\
**Answer / উত্তৰ: (D) Bridge / ব্ৰিজ**\
Explanation: It works at the data link layer. [X1]\
ব্যাখ্যা: ই ডাটা লিংক স্তৰত কাম কৰে।\
*B7-C11-0020 · Devices · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**21.** The card that lets a computer connect to a network is the:\
কম্পিউটাৰক নেটৱৰ্কৰ সৈতে সংযোগ কৰিবলৈ দিয়া কাৰ্ডটো কি?\
(A) Graphics card / গ্ৰাফিক্স কাৰ্ড\
(B) Sound card / ছাউণ্ড কাৰ্ড\
(C) NIC (Network Interface Card) / এন.আই.চি. (নেটৱৰ্ক ইণ্টাৰফেচ কাৰ্ড)\
(D) SIM card / ছিম কাৰ্ড\
**Answer / উত্তৰ: (C) NIC (Network Interface Card) / এন.আই.চি. (নেটৱৰ্ক ইণ্টাৰফেচ কাৰ্ড)**\
Explanation: Each NIC has its own hardware address. [X1]\
ব্যাখ্যা: প্ৰতিখন এন.আই.চি.ৰ নিজা হাৰ্ডৱেৰ ঠিকনা থাকে।\
*B7-C11-0021 · Devices · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**22.** Wi-Fi is based on which family of IEEE standards?\
ৱাই-ফাই আই.ই.ই.ই.ৰ কোন মানদণ্ড পৰিয়ালৰ ওপৰত আধাৰিত?\
(A) 802.11 / ৮০২.১১\
(B) 802.3 / ৮০২.৩\
(C) 802.15 / ৮০২.১৫\
(D) 1394 / ১৩৯৪\
**Answer / উত্তৰ: (A) 802.11 / ৮০২.১১**\
Explanation: 802.3 is Ethernet. [X1]\
ব্যাখ্যা: ৮০২.৩ হ'ল ইথাৰনেট।\
*B7-C11-0022 · Wireless · Hard · ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**23.** Network bandwidth or data speed is measured in:\
নেটৱৰ্কৰ বেণ্ডৱিথ বা ডাটাৰ গতি কিহেৰে জোখা হয়?\
(A) Pixels per inch / প্ৰতি ইঞ্চিত পিক্সেল\
(B) Bits per second (bps, Mbps) / প্ৰতি ছেকেণ্ডত বিট (বি.পি.এছ., এম.বি.পি.এছ.)\
(C) Hertz only / কেৱল হাৰ্টজ\
(D) Bytes per page / প্ৰতি পৃষ্ঠাত বাইট\
**Answer / উত্তৰ: (B) Bits per second (bps, Mbps) / প্ৰতি ছেকেণ্ডত বিট (বি.পি.এছ., এম.বি.পি.এছ.)**\
Explanation: Broadband plans are usually sold in Mbps. [X1]\
ব্যাখ্যা: ব্ৰডবেণ্ড প্লেন সাধাৰণতে এম.বি.পি.এছ.ত বিক্ৰী কৰা হয়।\
*B7-C11-0023 · Transmission · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**24.** Cable TV connections traditionally use:\
কেবল টিভি সংযোগত পৰম্পৰাগতভাৱে কি ব্যৱহাৰ হয়?\
(A) Twisted-pair cable only / কেৱল টুইষ্টেড-পেয়াৰ কেবল\
(B) Bluetooth / ব্লুটুথ\
(C) Infrared / ইনফ্ৰাৰেড\
(D) Coaxial cable / ক'এক্সিয়েল কেবল\
**Answer / উত্তৰ: (D) Coaxial cable / ক'এক্সিয়েল কেবল**\
Explanation: It has a central copper core surrounded by shielding. [X1]\
ব্যাখ্যা: ইয়াৰ মাজত তামৰ কেন্দ্ৰ আৰু চাৰিওফালে আৱৰণ থাকে।\
*B7-C11-0024 · Transmission · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**25.** A walkie-talkie, where only one side can talk at a time, uses:\
এবাৰত এফালেহে কথা ক'ব পৰা ৱাকী-টকীয়ে কি পদ্ধতি ব্যৱহাৰ কৰে?\
(A) Full-duplex communication / ফুল-ডুপ্লেক্স যোগাযোগ\
(B) Simplex communication / ছিমপ্লেক্স যোগাযোগ\
(C) Half-duplex communication / হাফ-ডুপ্লেক্স যোগাযোগ\
(D) No communication / কোনো যোগাযোগ নাই\
**Answer / উত্তৰ: (C) Half-duplex communication / হাফ-ডুপ্লেক্স যোগাযোগ**\
Explanation: A phone call is full-duplex; TV broadcasting is simplex. [X1]\
ব্যাখ্যা: ফোন কল ফুল-ডুপ্লেক্স; টিভি সম্প্ৰচাৰ ছিমপ্লেক্স।\
*B7-C11-0025 · Transmission · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**26.** The protocol that automatically gives IP addresses to devices joining a network is:\
নেটৱৰ্কত যোগ দিয়া ডিভাইচক স্বয়ংক্ৰিয়ভাৱে আই.পি. ঠিকনা দিয়া প্ৰ'ট'কলটো কি?\
(A) DHCP / ডি.এইচ.চি.পি.\
(B) FTP / এফ.টি.পি.\
(C) SMTP / এছ.এম.টি.পি.\
(D) HTML / এইচ.টি.এম.এল.\
**Answer / উত্তৰ: (A) DHCP / ডি.এইচ.চি.পি.**\
Explanation: Home Wi-Fi routers usually run DHCP. [X1]\
ব্যাখ্যা: ঘৰুৱা ৱাই-ফাই ৰাউটাৰে সাধাৰণতে ডি.এইচ.চি.পি. চলায়।\
*B7-C11-0026 · Protocols · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**27.** The topmost (seventh) layer of the OSI model is the:\
অ'.এছ.আই. মডেলৰ শীৰ্ষ (সপ্তম) স্তৰটো কি?\
(A) Application layer / এপ্লিকেচন স্তৰ\
(B) Network layer / নেটৱৰ্ক স্তৰ\
(C) Transport layer / ট্ৰেন্সপ'ৰ্ট স্তৰ\
(D) Session layer / চেছন স্তৰ\
**Answer / উত্তৰ: (A) Application layer / এপ্লিকেচন স্তৰ**\
Explanation: It is closest to the user's software, such as browsers. [X1]\
ব্যাখ্যা: ই ব্ৰাউজাৰৰ দৰে ব্যৱহাৰকাৰীৰ ছফ্টৱেৰৰ আটাইতকৈ ওচৰত।\
*B7-C11-0027 · OSI model · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**28.** A network in which every computer can act as both client and server is a:\
প্ৰতিটো কম্পিউটাৰে ক্লায়েণ্ট আৰু চাৰ্ভাৰ দুয়োটা হিচাপে কাম কৰিব পৰা নেটৱৰ্কক কি বোলা হয়?\
(A) Client–server network / ক্লায়েণ্ট-চাৰ্ভাৰ নেটৱৰ্ক\
(B) Peer-to-peer network / পিয়াৰ-টু-পিয়াৰ নেটৱৰ্ক\
(C) Mainframe network / মেইনফ্ৰেম নেটৱৰ্ক\
(D) Star network / ষ্টাৰ নেটৱৰ্ক\
**Answer / উত্তৰ: (B) Peer-to-peer network / পিয়াৰ-টু-পিয়াৰ নেটৱৰ্ক**\
Explanation: Small home networks often work this way. [X1]\
ব্যাখ্যা: সৰু ঘৰুৱা নেটৱৰ্ক প্ৰায়ে এনেদৰে কাম কৰে।\
*B7-C11-0028 · Network types · Moderate · ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

**29.** A private network that uses internet technology but is open only to an organisation's staff is an:\
ইণ্টাৰনেট প্ৰযুক্তি ব্যৱহাৰ কৰা, কিন্তু কেৱল প্ৰতিষ্ঠানৰ কৰ্মচাৰীৰ বাবে মুকলি ব্যক্তিগত নেটৱৰ্কক কি বোলা হয়?\
(A) Internet / ইণ্টাৰনেট\
(B) Extranet for the public / ৰাইজৰ বাবে এক্সট্ৰানেট\
(C) Darknet / ডাৰ্কনেট\
(D) Intranet / ইণ্ট্ৰানেট\
**Answer / উত্তৰ: (D) Intranet / ইণ্ট্ৰানেট**\
Explanation: An extranet gives limited access to outside partners. [X1]\
ব্যাখ্যা: এক্সট্ৰানেটে বাহিৰৰ অংশীদাৰক সীমিত প্ৰৱেশ দিয়ে।\
*B7-C11-0029 · Network types · Easy · ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P4, SSC-CGL-T2, SSC-CHSL-T2*

## 11.3 References and verification status / উৎস আৰু সত্যাপন

| Code | Source | Status |
| --- | --- | --- |
| C1 | NCERT / NIOS computer science and IT textbooks; SEBA Computer Science (Class IX–X) | **Book check pending** |
| C2 | Vendor documentation (Microsoft Support for Office and Windows) and standards bodies (IETF, W3C) | **Page check pending** |
| C3 | Government sources: MeitY, CERT-In, NPCI, UIDAI, Digital India and Sewa Setu portals | Checked online 19 November 2026 where marked |

| X1 | NCERT Computer Science (Class 12), "Computer Networks"; IEEE 802.11 standard overview | Checked December 2026 |
All 29 questions are **\[Practice\]**. Questions whose source is marked *check pending* stay at status Fact-checked (not Verified) until that check is done.\
আটাইকেইটা প্ৰশ্ন **\[অনুশীলনী\]**। উৎস *পৰীক্ষা বাকী* বুলি চিহ্নিত প্ৰশ্নবোৰ সেই পৰীক্ষা নোহোৱালৈকে "তথ্য-পৰীক্ষিত" (সত্যাপিত নহয়) হৈ থাকিব।
