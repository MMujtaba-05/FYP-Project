import PublicLayout from '../../components/layout/PublicLayout';

// Plain-language summaries of how this portal actually handles data and how it may be used.
// NOTE for the Municipal Corporation: have these texts reviewed by your legal office before launch.

function Section({ title, children }) {
  return (
    <section className="bg-white border border-ui-border/20 rounded-2xl shadow-sm p-6 space-y-2">
      <h2 className="text-base font-black text-brand-dark">{title}</h2>
      <div className="text-sm text-ui-text leading-relaxed space-y-2">{children}</div>
    </section>
  );
}

export function PrivacyPolicy() {
  return (
    <PublicLayout
      title="Privacy Policy"
      subtitle="How the MCM Mirpur complaint portal collects, uses and protects your information."
    >
      <div className="space-y-4 max-w-4xl">
        <Section title="What we collect">
          <ul className="list-disc pl-5 space-y-1">
            <li><strong>Account details:</strong> name, email, CNIC, phone number and residential sector you enter when registering.</li>
            <li><strong>Reports:</strong> photos, descriptions, categories and the map location you pin for each complaint.</li>
            <li><strong>Activity:</strong> upvotes, verification ratings and feedback, and the status history of tickets you are involved in.</li>
            <li><strong>Help-desk messages</strong> you send through the Support Center or Contact page.</li>
            <li><strong>Preferences</strong> you set in Settings (notifications, privacy and security options) and an optional profile photo.</li>
          </ul>
        </Section>
        <Section title="How we use it">
          <p>Your information is used only to receive, route and resolve civic complaints: to show reports to the municipal staff who handle them, to notify you about progress, and to let you verify completed work.</p>
          <p>Your name and report appear in the community feed and map so neighbours can support issues that affect them. Your CNIC, email and phone number are never shown to other citizens.</p>
        </Section>
        <Section title="Who can see your data">
          <p>Municipal administrators see all reports and account details needed to manage the service. Field workers see the tickets assigned to them, including the location and photos. We do not sell or share personal data with advertisers.</p>
        </Section>
        <Section title="Your choices and rights">
          <ul className="list-disc pl-5 space-y-1">
            <li>Update your profile and preferences at any time in <strong>Settings</strong>.</li>
            <li>Download a copy of everything linked to your account with <strong>Settings → Privacy → Export My Data</strong>.</li>
            <li>Delete your account with <strong>Settings → Privacy → Request Account Deletion</strong>. Reports you filed stay on the municipal record but are anonymised.</li>
          </ul>
        </Section>
        <Section title="Security">
          <p>Passwords are stored only as salted hashes. Sessions use signed tokens that expire, and you can choose an automatic sign-out after inactivity under Settings → Security.</p>
        </Section>
        <Section title="Maps and third-party services">
          <p>Maps are provided by OpenStreetMap and Esri, and address lookups by OpenStreetMap Nominatim. When you use the map, these services receive the map area or coordinates being viewed, but not your account details.</p>
        </Section>
      </div>
    </PublicLayout>
  );
}

export function TermsOfUse() {
  return (
    <PublicLayout title="Terms of Use" subtitle="Rules for using the MCM Mirpur complaint portal.">
      <div className="space-y-4 max-w-4xl">
        <Section title="Using the portal">
          <p>The portal lets residents of Mirpur, Azad Jammu &amp; Kashmir report municipal problems and lets municipal staff manage their resolution. You must provide accurate registration details and keep your password private.</p>
        </Section>
        <Section title="Reporting responsibly">
          <ul className="list-disc pl-5 space-y-1">
            <li>Report genuine civic issues with truthful descriptions and photos you have the right to share.</li>
            <li>Do not upload images of people in private situations, offensive material, or personal information about others.</li>
            <li>Deliberately false, duplicate or abusive reports may be removed and the account suspended.</li>
          </ul>
        </Section>
        <Section title="Verification of work">
          <p>When a field worker submits completion photos, the citizen who filed the report is asked to confirm or reject the repair. Please respond honestly so crews can be redeployed where needed.</p>
        </Section>
        <Section title="Field workers">
          <p>Worker accounts are activated only after administrative approval. Workers must upload genuine before/after evidence and must not claim or close tasks they have not performed.</p>
        </Section>
        <Section title="Service availability">
          <p>The municipality aims to keep the portal available at all times but may pause it for maintenance. Emergencies that threaten life or property should also be reported by phone to the relevant emergency service.</p>
        </Section>
      </div>
    </PublicLayout>
  );
}
