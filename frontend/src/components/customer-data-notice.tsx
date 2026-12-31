import "./customer-data-notice.css";

export default function CustomerDataNotice() {
  return <details className="customer-data-notice">
    <summary>What information Rove stores and why</summary>
    <div className="customer-data-notice-content">
      <p><strong>Account details.</strong> Your name, email, phone number, and preferred city are used for your account, sign-in, and rental support. Your password is stored as a one-way hash, so the app does not keep a readable copy.</p>
      <p><strong>Booking history.</strong> The selected car, rental dates, price, and booking status are kept so you can review your bookings and the relevant dealer can manage its rentals. The current dealer API shares your name and booking details, not your email address or phone number.</p>
      <p><strong>Reviews.</strong> A review’s display name, rating, and comment appear publicly only when you choose to publish it and give consent.</p>
      <p><strong>Identity documents.</strong> This demo does not collect or store driving-licence or government-ID images.</p>
      <p><strong>Export.</strong> You can download a JSON copy of your profile and booking history from the account page.</p>
      <p className="customer-data-notice-limit">This is a local portfolio demo. You can send an account-deletion request for owner review from this page. A request does not immediately delete your account or cancel existing bookings, and this demo does not perform instant self-service deletion. Avoid using real sensitive information.</p>
    </div>
  </details>;
}
