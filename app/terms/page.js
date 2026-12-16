import { SiteHeader, SiteFooter } from "@/components/site";

export const metadata = {
  title: "Terms of use — Rent Hub",
  description: "The terms that apply when you use Rent Hub.",
};

// Content mirrors the public legal pages at renthub.de5.net so the web app and
// the Android/iOS apps all link to the same policy on the primary domain.
const html = `<p class="eyebrow"><span class="dot" aria-hidden="true"></span>Terms</p>
      <h1>Terms of use</h1>
      <p class="doc-meta">Last updated: 1 November 2026</p>
      <p>
        These terms are an agreement between you and Arvion Technology, which operates Rent Hub in Sydney,
        Australia. By using Rent Hub, you agree to them. If you do not agree, do not use the service.
      </p>

      <h2>1. What Rent Hub is</h2>
      <p>
        Rent Hub is a marketplace that lets private owners and agents list rental properties and lets renters find
        them. Rent Hub is not a real estate agent, is not a party to any lease, and does not provide legal, tenancy or
        financial advice. The agreement for a rental is between the renter and the owner or agent.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>Give accurate details and keep your password private.</li>
        <li>Choose the right role: renter, private owner or agent.</li>
        <li>You are responsible for activity on your account.</li>
        <li>We may suspend or close an account that breaks these terms or harms other users.</li>
      </ul>

      <h2>3. Listings</h2>
      <ul>
        <li>You must own the property or be authorised to list it.</li>
        <li>The rent, bond, address and description must be accurate and not misleading.</li>
        <li>Use up to six photos. Only upload photos you have the right to use.</li>
        <li>Do not include discriminatory or unlawful wording. Listings are scanned under New South Wales Fair Trading rules and may be blocked before publishing.</li>
        <li>We may remove a listing after a report is upheld, or when it breaks these terms.</li>
      </ul>

      <h2>4. Agents</h2>
      <p>
        Agents publish with an Agent badge. An agent listing is <strong>$8 AUD for one listing for 28 days</strong>.
        It is a one-off fee, not a subscription. The fee, duration and Agent badge are shown before checkout. The
        listing expires automatically after 28 days (or 24 hours after it is marked rented), and a renewal requires
        a new four-week listing pass. Private owners list free for 7 days.
      </p>
      <p>
        Fees are charged through our payment provider at checkout. Except where required by law, a listing fee is
        not refundable after the listing has been published; if we remove a listing for breaching these terms, the
        fee is not refunded.
      </p>

      <h2>5. Facebook group posts</h2>
      <p>
        Public posts from the Landlords and Tenants Direct Facebook group may be imported into a review queue.
        An admin checks each post before it is published. Published posts keep the original author name and a link
        to the original post. If you want a post removed, contact support.
      </p>

      <h2>6. Free and paid features</h2>
      <p>
        Browsing and private-owner listings are free. Agent listings are $8 for 28 days. Optional featured
        placement and boosts are separate paid features and are not required to use Rent Hub. Prices are shown
        before you pay. Payments are handled by our payment provider.
      </p>

      <h2>7. Inspections and messaging</h2>
      <ul>
        <li>Keep conversations on Rent Hub so there is a record if something goes wrong.</li>
        <li>Do not use messaging for spam, harassment, or attempts to defraud another person.</li>
        <li>Inspection slots are 15 minutes unless the owner or agent says otherwise.</li>
        <li>Never send a bond or holding deposit before you have inspected a property.</li>
      </ul>

      <h2>8. Prohibited conduct</h2>
      <ul>
        <li>Fraud, scams, fake listings, bait pricing or impersonation.</li>
        <li>Unlawful, threatening, hateful or discriminatory content.</li>
        <li>Scraping, automated access, or attempts to break the service.</li>
        <li>Uploading malware or files you do not have the right to share.</li>
      </ul>

      <h2>9. Reports and moderation</h2>
      <p>
        Every listing has a report button. Reports go to an admin queue. We may remove a listing, restrict an
        account, or ask for more information. If you think a moderation decision is wrong, contact support.
      </p>

      <h2>10. Your content</h2>
      <p>
        You keep ownership of the content you upload. You give Rent Hub a licence to host, display and share that
        content for the purpose of running the marketplace. Do not upload content you do not have permission to use.
      </p>

      <h2>11. Third party services</h2>
      <p>
        Rent Hub relies on service providers for hosting, payments, identity checks and messaging, and links to
        third party sites such as Facebook and Instagram. Their terms also apply when you use them.
      </p>

      <h2>12. Disclaimers and liability</h2>
      <p>
        Rent Hub is provided as a marketplace. We do not guarantee that a listing is accurate, that a property is
        available, or that a person is who they say they are. To the extent permitted by law, we are not liable for
        indirect or consequential loss. Nothing in these terms excludes rights you have under the Australian
        Consumer Law that cannot be excluded.
      </p>

      <h2>13. Ending the agreement</h2>
      <p>
        You can stop using Rent Hub at any time. We may suspend or close an account for a serious breach of these
        terms, or where required by law.
      </p>

      <h2>14. Governing law</h2>
      <p>These terms are governed by the laws of New South Wales, Australia.</p>

      <h2>15. Contact</h2>
      <p>
        See the <a href="https://renthub.de5.net/support.html">support page</a> for the current contact route. It lists the mailbox
        that is live at launch.
      </p>
      <p><a href="/privacy">Read the privacy policy</a></p>`;

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />
      <main className="mx-auto w-full max-w-[880px] px-5 py-12 sm:px-8 sm:py-16">
        <div className="legal-doc" dangerouslySetInnerHTML={{ __html: html }} />
      </main>
      <SiteFooter />
    </div>
  );
}
