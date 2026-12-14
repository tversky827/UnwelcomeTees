export interface Policy { title: string; updated: string; body: string }

/** Policy copy rendered as simple HTML. Edit freely. */
export const POLICIES: Record<string, Policy> = {
  shipping: {
    title: "Shipping",
    updated: "December 2026",
    body: `
<p>Every UNWELCOME item is printed on demand by our production partners after you place your order. That's why nothing ships instantly — and why nothing goes to waste.</p>
<h2>Production time</h2>
<p>Most orders are produced in 2–5 business days. Large orders or peak seasons (hello, November) can take a little longer.</p>
<h2>Delivery time</h2>
<ul><li>United States: 3–7 business days after production.</li><li>International (where offered): 8–20 business days after production.</li></ul>
<p>Items in one order may ship separately from different production facilities. You'll get a tracking email for each package.</p>
<h2>Shipping costs</h2>
<p>Shipping is calculated at checkout based on your cart and destination. Any free-shipping offer is shown in your cart before you pay.</p>
<h2>Customs & duties</h2>
<p>International orders may be subject to import duties and taxes charged by your country. These are the recipient's responsibility.</p>
<h2>Wrong address</h2>
<p>Double-check your address at checkout. If you spot a mistake, email us within 12 hours — once an order is in production we can't change it. Packages returned due to an incorrect address can be reshipped at your cost.</p>
<h2>Lost packages</h2>
<p>If tracking shows delivered but you can't find it, check with neighbors and your carrier first, then contact us within 30 days and we'll help sort it out.</p>`,
  },
  returns: {
    title: "Returns & Refunds",
    updated: "December 2026",
    body: `
<p>Because each item is made to order just for you, we can't accept returns for change of mind, wrong size, or "my mom saw it."</p>
<h2>Defects, misprints and damage</h2>
<p>If your item arrives misprinted, defective, or damaged, email us within <strong>30 days of delivery</strong> with your order number and a clear photo. We'll send a free replacement or issue a full refund — your choice.</p>
<h2>Wrong item</h2>
<p>Got something you didn't order? Same deal: send a photo within 30 days and we'll make it right at no cost to you.</p>
<h2>Sizing</h2>
<p>Please check the size chart on each product page before ordering. Sizing issues aren't eligible for free replacement, but contact us — we'll try to help.</p>
<h2>Cancellations</h2>
<p>Orders can be cancelled for a full refund until they enter production (usually within a few hours of purchase). Email us ASAP.</p>
<h2>Refund timing</h2>
<p>Approved refunds go back to your original payment method and typically appear within 5–10 business days.</p>`,
  },
  privacy: {
    title: "Privacy Policy",
    updated: "December 2026",
    body: `
<p>We collect only what we need to run the store. We don't sell your data. We're edgy, not evil.</p>
<h2>What we collect</h2>
<ul><li>Order information: name, email, shipping address, phone (for delivery), and what you bought.</li><li>Account information if you create an account.</li><li>Payment details are processed by Stripe; we never see or store your full card number.</li><li>Usage data: pages viewed, items added to cart, and referral/UTM source, collected with first-party analytics and, if enabled, Google Analytics, Meta Pixel and TikTok Pixel.</li></ul>
<h2>How we use it</h2>
<ul><li>To produce and ship your order (we share your name, address and order details with our print-on-demand partner).</li><li>To send order confirmations, shipping notifications, and — only if you subscribe — marketing emails.</li><li>To understand which designs people like and improve the store.</li></ul>
<h2>Service providers</h2>
<p>Stripe (payments), Printify and its print providers (fulfillment), Supabase (hosting and database), our email provider, and analytics providers if enabled.</p>
<h2>Your rights</h2>
<p>You can request access to, correction of, or deletion of your personal data at any time by contacting us. You can unsubscribe from marketing emails using the link in any email.</p>
<h2>Cookies</h2>
<p>We use cookies and local storage to keep you signed in, remember your cart, and attribute referrals. Analytics cookies are used only when those tools are enabled.</p>`,
  },
  terms: {
    title: "Terms of Service",
    updated: "December 2026",
    body: `
<p>By using this site or buying from UNWELCOME you agree to these terms.</p>
<h2>The products</h2>
<p>Our designs are satire and humor. They are not statements of fact or endorsements. Colors on screen may vary slightly from the printed product; mockups are representative.</p>
<h2>Orders & pricing</h2>
<p>All prices are in USD. We reserve the right to refuse or cancel any order (for example, due to pricing errors or suspected fraud), in which case you'll be fully refunded.</p>
<h2>Intellectual property</h2>
<p>All designs, text and graphics on this site are owned by UNWELCOME. Don't copy, resell or reproduce them without written permission.</p>
<h2>Limitation of liability</h2>
<p>To the maximum extent permitted by law, our liability for any claim related to a purchase is limited to the amount you paid for that order.</p>
<h2>Changes</h2>
<p>We may update these terms from time to time. Continued use of the site means you accept the current version.</p>
<h2>Contact</h2>
<p>Questions? Use the contact page.</p>`,
  },
};
