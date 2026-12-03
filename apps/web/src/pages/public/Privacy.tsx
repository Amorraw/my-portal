import "./PublicPages.css";

export default function Privacy() {
  return (
    <div className="public-page">
      <h1>Privacy Policy</h1>
      <p className="public-page-note">
        This is a starting-point policy, not a substitute for legal review. Have it
        checked against your actual data handling and applicable privacy law
        (including PIPEDA if you operate in Canada) before relying on it.
      </p>
      <div className="public-prose">
        <h2>What we collect</h2>
        <p>
          Account details you provide directly (name, email, password), and the
          financial information you choose to enter or connect — account balances,
          transactions, goals, and similar records — so the app can show you your
          own financial picture. If you link a bank account, transaction data is
          retrieved through our banking data provider under your authorization.
        </p>
        <h2>How we use it</h2>
        <p>
          Solely to provide the app's features to you: calculations, projections,
          and the pages you see are built from your own data. We do not sell your
          personal or financial information.
        </p>
        <h2>Contact form submissions</h2>
        <p>
          Messages sent through the Contact page are stored so our team can read
          and respond to them, along with the sending IP address for spam and
          abuse prevention.
        </p>
        <h2>Data storage and security</h2>
        <p>
          Data is stored in a managed database, passwords are hashed (never stored
          in plain text), and connections to the app are encrypted in transit.
        </p>
        <h2>Your choices</h2>
        <p>
          You can update your profile information from Settings, and you can
          request deletion of your account and associated data by contacting us.
        </p>
        <h2>Changes to this policy</h2>
        <p>
          If this policy changes materially, we'll update this page and note the
          date below.
        </p>
        <p className="public-page-updated">Last updated: this page has not yet been dated by a formal review.</p>
      </div>
    </div>
  );
}
