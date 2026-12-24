import LegalPage from '@/components/LegalPage';

const sections = [
  {
    title: 'Using the services',
    content: 'You may use CrunchWebServices only in compliance with applicable laws and these terms. Keep your account credentials secure, provide accurate account information, and ensure that your users and workloads do not disrupt or compromise the services or other customers.',
  },
  {
    title: 'Cloud resources and availability',
    content: 'Service capabilities, regions, limits, and pricing may change. Cloud resources are supplied on an as-available basis and may depend on third-party infrastructure. We may suspend or restrict workloads that create a security risk, violate law, or materially affect service stability. You should maintain independent backups of important data.',
  },
  {
    title: 'Wallet, charges, and taxes',
    content: 'Services are charged against a prepaid wallet at the rates displayed for the applicable service. Usage can be deducted while resources are active; resources may be paused when the available balance is exhausted. You authorize us and our payment provider to process wallet top-ups. Applicable taxes, including GST, are charged or reported as required by law.',
  },
  {
    title: 'Your content and responsibilities',
    content: 'You retain rights in content you provide and are responsible for its legality, security, and backups. You grant us permission to process that content only as needed to provide, maintain, and secure the services you request.',
  },
  {
    title: 'Changes and contact',
    content: 'We may update these terms as our services or legal obligations change. Material changes will be posted here with an updated effective date. Continued use after an update takes effect means you accept the revised terms. Questions can be sent to crunchwebservices@email.com.',
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      intro="These terms govern access to the CrunchWebServices website, cloud platform, and related services. By creating an account or using the services, you agree to these terms."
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
