import { SiteHeader, SiteFooter } from "@/components/site";

export const metadata = {
  title: "Privacy policy — Rent Hub",
  description: "How Rent Hub collects, uses, stores and protects your information.",
};

// Content mirrors the public legal pages at renthub.de5.net so the web app and
// the Android/iOS apps all link to the same policy on the primary domain.
const html = `<p class="eyebrow"><span class="dot" aria-hidden="true"></span>Privacy</p>
      <h1>Privacy policy</h1>
      <p class="doc-meta">Last updated: 1 November 2026</p>
      <p>
        Rent Hub is operated by Arvion Technology in Sydney, Australia. This policy explains what we collect,
        why we collect it, and the choices you have. It covers the Rent Hub Android app, the iPhone app when it
        ships, and the web console at this site.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email address and password. A phone number is optional and stays private from other users.</li>
        <li><strong>Listing content:</strong> the title, address, suburb, rent, bond, photos, description and optional soundtrack that you choose to publish.</li>
        <li><strong>Messages:</strong> the messages you send through Rent Hub, so the other person can read them and so we can handle reports.</li>
        <li><strong>Activity:</strong> saved homes, saved searches, inspection bookings, reports and notifications.</li>
        <li><strong>Verification:</strong> for an identity check, we record a document reference and the outcome. Biometric material is not stored by Rent Hub.</li>
        <li><strong>Technical data:</strong> basic request logs, device type, app version and approximate location derived from the suburb you search or list. We do not track your precise location in the background.</li>
        <li><strong>Public Facebook group content:</strong> when a public post from the Landlords and Tenants Direct group is imported, we keep the post text, author name, media links, timestamp and permalink so the listing can credit the original post.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the marketplace: show listings, match searches, send messages and manage inspections.</li>
        <li>To keep the marketplace safe: verify identities, moderate reports, scan listings for discriminatory wording and prevent fraud.</li>
        <li>To run the Facebook group sync: parse public posts, queue them for an admin and publish only after approval.</li>
        <li>To send the notifications you have asked for, such as a new message or an inspection booking.</li>
        <li>To provide support and to meet our legal obligations.</li>
      </ul>
      <p>We do not sell your personal information.</p>

      <h2>Who can see what</h2>
      <ul>
        <li>Listing details are public, including the suburb, rent and photos you publish. Your phone number is not shown in a listing.</li>
        <li>Synced Facebook group listings show the original author name and a link to the original post, because the post was public in the group.</li>
        <li>Messages are visible to the people in the conversation and to Rent Hub administrators when a report is reviewed.</li>
        <li>We use service providers for hosting, databases, payments, identity checks and messaging. They process data on our instructions.</li>
        <li>We may disclose information if required by law, or as part of a business transfer.</li>
      </ul>

      <h2>Facebook group sync</h2>
      <p>
        Posts from the public Landlords and Tenants Direct Facebook group are imported into a review queue and are
        not published automatically. An admin approves, rejects or re-parses each post. If you wrote a post and want
        it removed from Rent Hub, contact support and we will remove the listing and the queued post.
      </p>

      <h2>Storage and security</h2>
      <p>
        We use access controls, encrypted connections and reasonable technical safeguards to protect your data.
        No online service can promise perfect security, so keep your password private and tell us if you notice
        anything unusual.
      </p>

      <h2>Retention and deletion</h2>
      <p>
        We keep account and listing data while your account is active. Listings can be archived or deleted from
        your dashboard. If you ask us to delete your account, we will delete or anonymise your personal
        information, except where we need to keep a record for fraud prevention, dispute resolution or the law.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>You can edit your profile, listings, photos and soundtrack at any time.</li>
        <li>You can archive or delete a listing from the dashboard.</li>
        <li>You can ask for a copy of your information, or ask us to correct or delete it.</li>
        <li>You can opt out of non-essential notifications in the app settings.</li>
      </ul>
      <p>
        If you think we have handled your information incorrectly, contact us first. You can also contact the
        Office of the Australian Information Commissioner (OAIC) about a privacy complaint.
      </p>

      <h2>Children</h2>
      <p>Rent Hub is for people aged 18 and over. We do not knowingly collect information from children.</p>

      <h2>Changes</h2>
      <p>If this policy changes, we will update the date at the top of this page and, for material changes, tell you in the app.</p>

      <h2>Contact</h2>
      <p>
        Use the <a href="https://renthub.de5.net/support.html">support page</a> for the current contact route. The support page shows
        the mailbox that is live at launch.
      </p>
      <p><a href="/terms">Read the terms of use</a></p>`;

export default function PrivacyPage() {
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
