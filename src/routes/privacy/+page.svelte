<script lang="ts">
	const contactEmail = 'valtherosz@gmail.com';
	const updated = '18 September 2026';

	const sections = [
		{ id: 'collect', th: 'ข้อมูลที่เราเก็บ', en: 'Data we collect' },
		{ id: 'purposes', th: 'วัตถุประสงค์และฐานทางกฎหมาย', en: 'Purposes and legal basis' },
		{ id: 'processors', th: 'ผู้ให้บริการภายนอก', en: 'Third-party processors' },
		{ id: 'cookies', th: 'คุกกี้และการจัดเก็บในเบราว์เซอร์', en: 'Cookies and browser storage' },
		{ id: 'retention', th: 'ระยะเวลาการเก็บรักษา', en: 'Retention' },
		{ id: 'rights', th: 'สิทธิของคุณ', en: 'Your rights' },
		{ id: 'transfer', th: 'การส่งข้อมูลข้ามประเทศ', en: 'Cross-border transfers' },
		{ id: 'security', th: 'ความปลอดภัย', en: 'Security' },
		{ id: 'contact', th: 'ติดต่อเรา', en: 'Contact' }
	];
</script>

<svelte:head>
	<title>Privacy Policy — ValphaSignet</title>
	<link rel="canonical" href="https://www.valphasignet.xyz/privacy" />
	<meta name="description" content="How ValphaSignet collects, uses, and protects your personal data (PDPA Thailand)." />
</svelte:head>

<div class="bg-background min-h-screen">
	<div class="mx-auto max-w-3xl px-6 py-12 md:py-16">
		<header class="mb-10">
			<h1 class="text-3xl font-bold md:text-4xl">Privacy Policy / นโยบายความเป็นส่วนตัว</h1>
			<p class="text-muted-foreground mt-3 text-sm md:text-base">
				Last updated / อัปเดตล่าสุด: {updated}
			</p>
		</header>

		<!-- ══════════ ENGLISH ══════════ -->
		<div>
			<h2 class="mb-6 text-2xl font-bold">English version</h2>

			<p class="text-muted-foreground mb-8 text-sm leading-relaxed">
				This English version is provided for convenience. The Thai version below is the primary notice
				for users in Thailand; both describe the same practices.
			</p>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">1. Data we collect</h3>
				<ul class="text-muted-foreground list-disc space-y-2 pl-6 text-sm leading-relaxed">
					<li><strong>Account:</strong> email and LINE/Google OAuth identity (managed by Clerk). The app itself only reads your email and user id — never your name or profile details.</li>
					<li><strong>Portfolio:</strong> positions, quantities, average cost, P&amp;L, cash balance, deposits/withdrawals, and your trade journal (including self-recorded emotions).</li>
					<li><strong>Alert channels:</strong> LINE user id (only when you link it yourself) and email for delivery.</li>
					<li><strong>Usage:</strong> daily AI usage counts, email send logs, alert history.</li>
					<li><strong>Billing:</strong> Stripe customer id (card data never touches our servers).</li>
					<li><strong>Never collected:</strong> real name, address, phone, national id, birthdate. No tracking, analytics, or advertising cookies.</li>
				</ul>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">2. Purposes and legal basis (PDPA)</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Consent (email/LINE alert opt-ins — withdraw anytime in Settings), contract (providing the
					portfolio, alert, and subscription services you signed up for), and legitimate interest
					(rate limiting, abuse prevention, security).
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">3. Third-party processors</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					See the table in the Thai section above: Clerk (auth, US), Supabase (database, Singapore),
					Cloudflare (edge compute, global), Vercel (hosting, Singapore), Resend (email, US), LINE
					(notifications, JP/TH), Stripe (billing, US), Vercel AI Gateway &amp; OpenRouter (AI chat
					context — no name/email in prompts), and QuickChart.io (five anonymous price points for
					LINE chart images). Market-data providers (Finnhub, Yahoo, TradingView, FMP) receive
					tickers only — never personal data.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">4. Cookies</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Essential cookies only: sign-in (Clerk), language, and theme. No tracking, analytics, or
					advertising cookies. AI chat history stays in your browser's localStorage and is never
					stored server-side.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">5. Retention</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Data is kept while your account is active. Read notifications: 90 days. Email logs: 90
					days. AI usage stats: 1 year. Transient caches: minutes to days. Account deletion removes
					everything within 30 days (except consent records we must retain as legal proof).
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">6. Your rights</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Access, rectification, erasure, objection, restriction, and portability under PDPA sections
					30–36. Self-service: "Download my data" (JSON export of all your tables) and "Delete my
					account" in Settings. Channel consent can be withdrawn anytime in Settings. Direct
					requests: <a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a> — answered within 30 days.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">7. Cross-border transfers</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Personal data may be transferred to processors in the US, Singapore, and Japan (see
					section 3) under contractual safeguards (data processing agreements with each provider).
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">8. Security &amp; breach response</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					TLS everywhere, row-level security, webhook signature verification, and a strict
					Content-Security-Policy. In the event of a personal data breach we notify Thailand's PDPC
					within 72 hours and affected users without delay when the risk is high.
				</p>
			</section>

			<section>
				<h3 class="mb-3 text-lg font-semibold">9. Contact</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Data controller: ValphaSignet —
					<a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a>
					or via <a class="text-primary hover:underline" href="/support">Support</a>.
				</p>
			</section>
		</div>

		<!-- ══════════ THAI ══════════ -->
		<div class="border-t pt-10">
			<h2 class="mb-6 text-2xl font-bold">เวอร์ชันภาษาไทย (Thai version)</h2>
			<p class="text-muted-foreground mb-8 text-sm leading-relaxed">
				ฉบับภาษาไทยคือฉบับหลักสำหรับผู้ใช้ในประเทศไทย — เนื้อหาเดียวกับฉบับภาษาอังกฤษด้านบน
			</p>
		<nav aria-label="สารบัญ" class="mb-12 rounded-lg border p-5">
			<p class="mb-3 text-sm font-semibold">สารบัญ</p>
			<ul class="grid gap-1.5 text-sm sm:grid-cols-2">
				{#each sections as s (s.id)}
					<li><a class="text-primary hover:underline" href="#{s.id}">{s.th}</a></li>
				{/each}
			</ul>
		</nav>

		<section id="collect" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">1. ข้อมูลที่เราเก็บ (Data we collect)</h2>
			<ul class="text-muted-foreground list-disc space-y-2 pl-6 text-sm leading-relaxed">
				<li><strong>ข้อมูลบัญชี:</strong> อีเมล และตัวตนจาก LINE / Google ที่คุณใช้สมัคร (ดูแลโดย Clerk ผู้ให้บริการยืนยันตัวตน) แอปอ่านเพียงอีเมลและรหัสผู้ใช้</li>
				<li><strong>ข้อมูลพอร์ตโฟลิโอ:</strong> รายการถือครอง จำนวน ราคาซื้อเฉลี่ย กำไร/ขาดทุน ยอดเงินสด บันทึกฝาก-ถอน และสมุดบันทึกการเทรด (รวมถึงอารมณ์ที่คุณบันทึกเอง)</li>
				<li><strong>ช่องทางแจ้งเตือน:</strong> รหัสผู้ใช้ LINE (เมื่อคุณเชื่อมต่อเอง) และอีเมลสำหรับส่งการแจ้งเตือน</li>
				<li><strong>ประวัติการใช้งาน:</strong> การใช้ AI ต่อวัน บันทึกการส่งอีเมล และประวัติการแจ้งเตือน</li>
				<li><strong>การเรียกเก็บเงิน:</strong> รหัสลูกค้า Stripe (แอปไม่เก็บข้อมูลบัตร)</li>
				<li><strong>ไม่เก็บ:</strong> ชื่อจริง ที่อยู่ เบอร์โทร รหัสบัตรประชาชน วันเกิด และไม่มีคุกกี้ติดตาม/โฆษณา</li>
			</ul>
		</section>

		<section id="purposes" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">2. วัตถุประสงค์และฐานทางกฎหมาย (Purposes and legal basis)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				เราประมวลผลข้อมูลของคุณตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) บนฐาน:
				<strong>ความยินยอม</strong> (การเปิดรับอีเมล/LINE แจ้งเตือน — ยกเลิกได้ทุกเมื่อใน Settings),
				<strong>การเป็นภาคีแห่งสัญญา</strong> (การให้บริการพอร์ตโฟลิโอ การแจ้งเตือน และการเรียกเก็บเงินตามแพ็กเกจที่คุณสมัคร) และ
				<strong>ผลประโยชน์อันชอบธรรม</strong> (ป้องกันการใช้งานผิดปกติ และความปลอดภัยของระบบ)
			</p>
		</section>

		<section id="processors" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">3. ผู้ให้บริการภายนอก (Third-party processors)</h2>
			<div class="overflow-x-auto">
				<table class="w-full text-left text-sm">
					<thead>
						<tr class="border-b text-muted-foreground">
							<th class="py-2 pr-4 font-medium">ผู้ให้บริการ</th>
							<th class="py-2 pr-4 font-medium">ข้อมูลที่ส่ง</th>
							<th class="py-2 font-medium">ประเทศ</th>
						</tr>
					</thead>
					<tbody class="text-muted-foreground">
						<tr class="border-b"><td class="py-2 pr-4">Clerk</td><td class="py-2 pr-4">อีเมล ตัวตน OAuth</td><td class="py-2">สหรัฐอเมริกา</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Supabase</td><td class="py-2 pr-4">ข้อมูลผู้ใช้ทั้งหมด (ฐานข้อมูลหลัก)</td><td class="py-2">สิงคโปร์</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Cloudflare</td><td class="py-2 pr-4">การประมวลผลขอบเขต (ไม่มีข้อมูลส่วนบุคคลในแคช)</td><td class="py-2">ทั่วโลก</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Vercel</td><td class="py-2 pr-4">โฮสติ้งแอป</td><td class="py-2">สิงคโปร์</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Resend</td><td class="py-2 pr-4">อีเมลผู้รับ + เนื้อหาแจ้งเตือน</td><td class="py-2">สหรัฐอเมริกา</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">LINE Corporation</td><td class="py-2 pr-4">รหัสผู้ใช้ LINE + ข้อความแจ้งเตือน</td><td class="py-2">ญี่ปุ่น/ไทย</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Stripe</td><td class="py-2 pr-4">อีเมล รหัสผู้ใช้ (สำหรับการเรียกเก็บเงิน)</td><td class="py-2">สหรัฐอเมริกา</td></tr>
						<tr class="border-b"><td class="py-2 pr-4">Vercel AI Gateway / OpenRouter</td><td class="py-2 pr-4">บริบทพอร์ตโฟลิโอและข้อความแชท (ไม่มีชื่อ/อีเมล) — OpenRouter ไม่ได้รับตัวระบุผู้ใช้</td><td class="py-2">สหรัฐอเมริกา</td></tr>
						<tr><td class="py-2">QuickChart.io</td><td class="py-2">ราคา 5 จุด (ไม่มีตัวระบุใด ๆ) สำหรับภาพกราฟใน LINE</td><td class="py-2">สหรัฐอเมริกา</td></tr>
					</tbody>
				</table>
			</div>
		</section>

		<section id="cookies" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">4. คุกกี้และการจัดเก็บในเบราว์เซอร์ (Cookies)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				แอปใช้เฉพาะ<strong>คุกกี้จำเป็น</strong>: การเข้าสู่ระบบ (Clerk) ภาษา และธีม — เรา<strong>ไม่ใช้</strong>คุกกี้เพื่อการติดตาม วิเคราะห์ หรือโฆษณา
				ประวัติแชท AI เก็บไว้ใน localStorage ของเบราว์เซอร์คุณเท่านั้น (ล้างได้จากปุ่ม Clear chat history)
			</p>
		</section>

		<section id="retention" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">5. ระยะเวลาการเก็บรักษา (Retention)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				เก็บข้อมูลตราบเท่าที่บัญชีของคุณยังใช้งาน การแจ้งเตือนที่อ่านแล้วเก็บ 90 วัน บันทึกการส่งอีเมล 90 วัน
				สถิติการใช้ AI 1 ปี และระบบลบข้อมูลชั่วคราวอัตโนมัติตามรอบ เมื่อคุณลบบัญชี ข้อมูลทั้งหมดจะถูกลบภายใน 30 วัน
				(เว้นแต่บันทึกความยินยอมที่กฎหมายกำหนดให้เก็บไว้เป็นหลักฐาน)
			</p>
		</section>

		<section id="rights" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">6. สิทธิของคุณ (Your rights)</h2>
			<p class="text-muted-foreground mb-3 text-sm leading-relaxed">
				ตาม PDPA คุณมีสิทธิขอเข้าถึง แก้ไข ลบ (ลบตัวตน) คัดค้าน จำกัดการประมวลผล และขอโอนย้ายข้อมูลของคุณ:
			</p>
			<ul class="text-muted-foreground list-disc space-y-2 pl-6 text-sm leading-relaxed">
				<li><strong>ดาวน์โหลดข้อมูล:</strong> ปุ่ม "Download my data" ใน Settings (ไฟล์ JSON ครบทุกตาราง)</li>
				<li><strong>ลบบัญชี:</strong> ปุ่ม "Delete my account" ใน Settings — ลบบัญชีและข้อมูลทั้งหมดถาวร</li>
				<li><strong>แก้ไขข้อมูล:</strong> แก้ไขได้เองในแอปทุกส่วน (พอร์ตโฟลิโอ สมุดบันทึก การแจ้งเตือน)</li>
				<li><strong>เพิกถอนความยินยอม:</strong> ปิดอีเมล/LINE แจ้งเตือนได้ทุกเมื่อใน Settings</li>
				<li><strong>ติดต่อโดยตรง:</strong> <a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a></li>
			</ul>
			<p class="text-muted-foreground mt-3 text-sm leading-relaxed">
				เราจะตอบกลับภายใน 30 วันนับแต่ได้รับคำขอ
			</p>
		</section>

		<section id="transfer" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">7. การส่งข้อมูลข้ามประเทศ (Cross-border transfers)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ข้อมูลของคุณอาจถูกส่งไปยังผู้ให้บริการในสหรัฐอเมริกา สิงคโปร์ และญี่ปุ่น ตามตารางในข้อ 3
				โดยเราใช้มาตรการคุ้มครองตามสัญญาข้อตกลงการประมวลผลข้อมูล (DPA) กับผู้ให้บริการเหล่านั้น
			</p>
		</section>

		<section id="security" class="mb-10 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">8. ความปลอดภัย (Security)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				เราใช้การเข้ารหัสการเชื่อมต่อ (TLS) การควบคุมการเข้าถึงระดับแถว (RLS) การยืนยันลายเซ็นสำหรับ Webhook
				และนโยบายความปลอดภัยเนื้อหา (CSP) หากเกิดเหตุละเมิดข้อมูล เราจะแจ้งคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (PDPC) ภายใน 72 ชั่วโมง
				และแจ้งคุณทันทีหากมีความเสี่ยงสูง
			</p>
		</section>

		<section id="contact" class="mb-12 scroll-mt-8">
			<h2 class="mb-4 text-xl font-semibold">9. ติดต่อเรา (Contact)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ผู้ควบคุมข้อมูล: ValphaSignet — อีเมล
				<a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a>
				หรือผ่าน<a class="text-primary hover:underline" href="/support">หน้า Support</a>
			</p>
		</section>
		</div>
	</div>
</div>
