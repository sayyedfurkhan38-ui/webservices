import LegalPage from '@/components/LegalPage';

const sections = [
  {
    title: 'Wallet top-ups',
    content: 'Wallet top-ups add prepaid funds to your CrunchWebServices account and are not a subscription. If a top-up is duplicated, unauthorized, or not credited after successful payment, contact support with the payment reference so we can investigate and correct the ledger where appropriate.',
  },
  {
    title: 'Consumed credits',
    content: 'Credits already consumed by cloud resources, storage, requests, or other usage are non-refundable. Usage is metered as described in the console, and active resources may continue to consume wallet funds until stopped or paused.',
  },
  {
    title: 'Unused balance and cancellation',
    content: 'You may stop using the services and request review of any unused wallet balance by emailing crunchwebservices@email.com from your account email and including the relevant transaction reference. Refund eligibility is assessed under applicable law and payment-provider rules; approved refunds are returned to the original payment method where possible. Closing an account does not reverse charges for consumed usage.',
  },
  {
    title: 'Processing and exceptions',
    content: 'Approved refunds may take additional time to appear depending on your bank or payment provider. Nothing in this policy limits rights that cannot be waived under applicable consumer-protection law.',
  },
];

export default function RefundPolicyPage() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      intro="This policy applies to prepaid wallet deposits and cancellation of CrunchWebServices cloud and web services."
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
