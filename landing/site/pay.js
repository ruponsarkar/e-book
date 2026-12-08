// Premium payment page (server/src/routes/pay.js): opens Razorpay Checkout and confirms the payment.
(function () {
  var data = JSON.parse(document.getElementById('pay-data').textContent);
  var btn = document.getElementById('pay');
  var err = document.getElementById('err');
  function fail(msg) {
    err.textContent = msg;
    err.hidden = false;
    btn.disabled = false;
    btn.textContent = 'Try again';
  }
  function verify(r) {
    btn.disabled = true;
    btn.textContent = 'Confirming…';
    fetch('/pay/' + data.token + '/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) })
      .then(function (res) { return res.json(); })
      .then(function (d) {
        if (!d.ok) return fail(d.message || 'Payment could not be confirmed.');
        document.querySelector('.pay-card').outerHTML = d.html;
        setTimeout(function () { window.location.href = 'exambook://premium'; }, 1200);
      })
      .catch(function () { fail('Network problem. If money was taken, Premium will start within a few minutes.'); });
  }
  function open() {
    if (!window.Razorpay) return fail('Could not load the payment window. Check your internet and reload.');
    err.hidden = true;
    var rzp = new window.Razorpay({
      key: data.keyId,
      order_id: data.orderId,
      amount: data.amount,
      currency: 'INR',
      name: data.name,
      description: data.description,
      image: '/site/logo-512.png',
      prefill: data.prefill,
      theme: { color: '#1f3a5f' },
      handler: verify,
      modal: { ondismiss: function () { btn.disabled = false; btn.textContent = 'Pay again'; } },
    });
    rzp.on('payment.failed', function (r) { fail((r.error && r.error.description) || 'Payment failed. Please try again.'); });
    btn.disabled = true;
    rzp.open();
  }
  btn.addEventListener('click', open);
  setTimeout(open, 400);
})();
