<script lang="ts">
	const contactEmail = 'valtherosz@gmail.com';
	const updated = '18 September 2026';
</script>

<svelte:head>
	<title>Terms of Service — ValphaSignet</title>
	<link rel="canonical" href="https://www.valphasignet.xyz/terms" />
	<meta name="description" content="Terms of service for using ValphaSignet." />
</svelte:head>

<div class="bg-background min-h-screen">
	<div class="mx-auto max-w-3xl px-6 py-12 md:py-16">
		<header class="mb-10">
			<h1 class="text-3xl font-bold md:text-4xl">Terms of Service / ข้อกำหนดการใช้บริการ</h1>
			<p class="text-muted-foreground mt-3 text-sm md:text-base">
				Last updated / อัปเดตล่าสุด: {updated}
			</p>
		</header>
		<!-- ══════════ ENGLISH ══════════ -->
		<div>
			<h2 class="mb-6 text-2xl font-bold">English version</h2>

			<p class="text-muted-foreground mb-8 text-sm leading-relaxed">
				This English version is provided for convenience. The Thai version below is the primary notice
				for users in Thailand; both describe the same terms.
			</p>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">1. The service</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					ValphaSignet is a portfolio tracking and alert service for US stocks, ETFs, and crypto.
					It is read-only: we are not a broker, we never hold your funds or securities, and we
					place no orders on your behalf.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">2. Not investment advice</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					All quotes, analytics, AI insights, and alerts are for information only and are not
					licensed investment advice. Market data may be delayed, inaccurate, or incomplete; AI
					outputs may be wrong. Investment decisions are solely yours.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">3. Your account</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					You must be at least 18 years old, keep your credentials secure, and provide accurate
					information. By creating an account you accept these terms and the
					<a class="text-primary hover:underline" href="/privacy">Privacy Policy</a>.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">4. Acceptable use</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					No unlawful activity, attempts to breach the service, scraping of other users' data, or
					disruption of the service. We may limit or suspend accounts that violate these rules.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">5. Billing</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					Plans (Free/Premium/Investor) and prices are listed on the
					<a class="text-primary hover:underline" href="/support">Support page</a>; payments are
					processed by Stripe. Cancel anytime from Settings — access continues to the end of the
					paid period. Fees already paid are non-refundable except where required by law.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">6. Your data and termination</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					The portfolio data you enter is yours — export a copy anytime from Settings. Deleting
					your account terminates this agreement and your data is removed per the
					<a class="text-primary hover:underline" href="/privacy">Privacy Policy</a>.
				</p>
			</section>

			<section class="mb-8">
				<h3 class="mb-3 text-lg font-semibold">7. Liability</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					The service is provided "as is" without warranties of uninterrupted or error-free
					operation. Our total liability to you is limited to the fees you paid in the 12 months
					preceding the claim.
				</p>
			</section>

			<section>
				<h3 class="mb-3 text-lg font-semibold">8. Governing law</h3>
				<p class="text-muted-foreground text-sm leading-relaxed">
					These terms are governed by the laws of Thailand, including the Personal Data Protection
					Act B.E. 2562 (2019). We may update these terms with advance notice — contact:
					<a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a>
				</p>
			</section>
		</div>

		<!-- ══════════ THAI ══════════ -->
		<div class="border-t pt-10">
			<h2 class="mb-6 text-2xl font-bold">เวอร์ชันภาษาไทย (Thai version)</h2>
		<!-- ══════════ THAI ══════════ -->
		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">1. บริการ (The service)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ValphaSignet เป็นบริการติดตามพอร์ตโฟลิโอและแจ้งเตือนราคาสำหรับหุ้นสหรัฐ ETF และคริปโต
				โดยเป็นบริการแบบอ่านอย่างเดียว (read-only) — ไม่ใช่โบรกเกอร์ ไม่ถือเงินหรือหลักทรัพย์ของคุณ
				และไม่มีส่วนเกี่ยวข้องกับการสั่งซื้อขาย
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">2. ไม่ใช่คำแนะนำการลงทุน (Not investment advice)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ข้อมูลราคา การวิเคราะห์ ความเห็น AI และการแจ้งเตือนทั้งหมดมีเพื่อการอ้างอิงเท่านั้น
				ไม่ถือเป็นคำแนะนำการลงทุนจากผู้ให้คำปรึกษาที่มีใบอนุญาต การตัดสินใจลงทุนเป็นของคุณเองทั้งหมด
				ข้อมูลตลาดอาจล่าช้า ผิดพลาด หรือไม่สมบูรณ์ และ AI อาจให้ข้อมูลที่ไม่ถูกต้อง
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">3. บัญชีผู้ใช้ (Your account)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				คุณต้องมีอายุ 18 ปีขึ้นไป รับผิดชอบต่อการรักษาความปลอดภัยของบัญชี และให้ข้อมูลที่ถูกต้อง
				การสมัครถือว่าคุณยอมรับข้อกำหนดนี้และ<a class="text-primary hover:underline" href="/privacy">นโยบายความเป็นส่วนตัว</a>
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">4. การใช้บริการที่เหมาะสม (Acceptable use)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ห้ามใช้บริการเพื่อกิจกรรมผิดกฎหมาย พยายามเจาะระบบ เก็บข้อมูลผู้ใช้อื่น หรือทำให้บริการเสียหาย
				เราอาจจำกัดหรือระงับบัญชีที่ละเมิด
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">5. ค่าบริการและการยกเลิก (Billing)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				แพ็กเกจ Freemium/Premium/Investor และราคาแสดงใน<a class="text-primary hover:underline" href="/support">หน้า Support</a>
				ชำระผ่าน Stripe — ยกเลิกได้ทุกเมื่อจาก Settings บริการคงอยู่ถึงสิ้นรอบที่ชำระแล้ว
				ค่าธรรมเนียมที่ชำระแล้วไม่คืน ยกเว้นตามที่กฎหมายกำหนด
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">6. ข้อมูลของคุณและการลบบัญชี (Your data and termination)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				การที่คุณป้อนข้อมูลพอร์ตโฟลิโอถือเป็นข้อมูลของคุณ — ดาวน์โหลดสำเนาได้จาก Settings
				การลบบัญชีเป็นการยุติสัญญานี้ และข้อมูลของคุณจะถูกลบตาม<a class="text-primary hover:underline" href="/privacy">นโยบายความเป็นส่วนตัว</a>
			</p>
		</section>

		<section class="mb-10">
			<h2 class="mb-4 text-xl font-semibold">7. ข้อจำกัดความรับผิด (Liability)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				บริการจัดให้ "ตามสภาพ" เราไม่รับประกันว่าบริการจะไม่มีข้อผิดพลาดหรือไม่หยุดชะงัก
				ในกรณีใด ๆ ความรับผิดรวมของเราต่อคุณจะไม่เกินค่าบริการที่คุณชำระใน 12 เดือนก่อนหน้า
			</p>
		</section>

		<section class="mb-12">
			<h2 class="mb-4 text-xl font-semibold">8. กฎหมายที่ใช้บังคับ (Governing law)</h2>
			<p class="text-muted-foreground text-sm leading-relaxed">
				ข้อกำหนดนี้อยู่ภายใต้กฎหมายไทย รวมถึงพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562
				เราอาจปรับปรุงข้อกำหนดนี้และจะแจ้งให้ทราบล่วงหน้า —
				ติดต่อ: <a class="text-primary hover:underline" href="mailto:{contactEmail}">{contactEmail}</a>
			</p>
		</section>
		</div>
	</div>
</div>
