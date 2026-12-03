import "./PublicPages.css";

export default function Terms() {
  return (
    <div className="public-page">
      <h1>Terms of Service</h1>
      <p className="public-page-note">
        This is a starting-point terms page, not a substitute for legal review.
        Have it checked before relying on it.
      </p>
      <div className="public-prose">
        <h2>Educational tool, not financial advice</h2>
        <p>
          This app provides general information, calculators, and projections to
          help you understand your own finances. It is not personalized financial,
          tax, legal, or investment advice, and it does not replace a qualified
          professional for decisions that carry real consequences.
        </p>
        <h2>Your account</h2>
        <p>
          You're responsible for keeping your login credentials secure and for the
          accuracy of the information you enter. You must be old enough to enter a
          binding agreement in your jurisdiction to create an account.
        </p>
        <h2>Acceptable use</h2>
        <p>
          Don't use the app to submit false information, attempt to access other
          users' data, or interfere with the service (including automated abuse of
          the Contact form or login).
        </p>
        <h2>No guarantee of accuracy</h2>
        <p>
          Projections and estimates are based on the data you provide and general
          assumptions; they are not guarantees of future results. Tax and
          government program rules change over time — always confirm current
          figures with official sources before acting on them.
        </p>
        <h2>Service availability</h2>
        <p>
          We aim to keep the service available and your data intact, but we don't
          guarantee uninterrupted access and recommend keeping your own records of
          anything important.
        </p>
        <h2>Changes</h2>
        <p>
          These terms may be updated from time to time; continued use of the app
          after a change means you accept the update.
        </p>
      </div>
    </div>
  );
}
