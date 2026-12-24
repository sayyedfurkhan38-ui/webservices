import LegalPage from '@/components/LegalPage';

const sections = [
  {
    title: 'Information we collect',
    content: 'We collect account details supplied through sign-in, such as your name, email address, and account identifier. When you use our cloud and web services, we process service configuration, resource metadata, usage and diagnostic events, support messages, and billing records needed to operate your account.',
  },
  {
    title: 'How we use information',
    content: 'We use this information to authenticate users, provision and secure services, meter usage, manage prepaid wallet balances, provide support, prevent abuse, and meet legal and accounting obligations. We do not use customer content to advertise to you.',
  },
  {
    title: 'Cloud usage and service providers',
    content: 'Your workloads and data are handled to deliver the services you configure. Infrastructure, identity, and payment providers may process information on our behalf under their own security and privacy practices. You are responsible for choosing appropriate regions, access controls, and retention settings for data you upload.',
  },
  {
    title: 'Payments and security',
    content: 'Payments are handled by the payment gateway shown at checkout. Payment credentials are submitted to that provider; CrunchWebServices does not intentionally store full card numbers or card security codes. We retain transaction references, amounts, and wallet ledger entries to reconcile payments. We use reasonable safeguards, but no internet service can guarantee absolute security.',
  },
  {
    title: 'Retention and your choices',
    content: 'We retain account, usage, and transaction records for as long as needed to provide the service and satisfy legal, security, and accounting requirements. You may request access, correction, or deletion of personal information by contacting support; some records may need to be retained where required by law or to resolve disputes.',
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="This policy explains how CrunchWebServices collects, uses, and protects information when you visit our website or use our cloud and web services."
    >
      {sections.map((section) => (
        <section key={section.title}>
          <h2 className="text-lg font-semibold text-white">{section.title}</h2>
          <p className="mt-2 leading-7 text-slate-400">{section.content}</p>
        </section>
      ))}
    </LegalPage>
  );
}
