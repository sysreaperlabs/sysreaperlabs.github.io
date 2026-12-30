// Builds an email in the visitor's own mail app. Nothing is sent to a third party.
(function () {
  'use strict';
  var ADDRESS = 'info@sysreaperlabs.com';
  var form = document.getElementById('contact-form');
  var status = document.getElementById('form-status');
  if (!form) return;
  form.hidden = false;

  function value(name) { return form.elements[name].value.trim(); }

  function compose() {
    var company = value('company');
    var lines = [value('message'), '', value('name')];
    if (company) lines.push(company);
    return { subject: value('topic') + (company ? ' - ' + company : ''), body: lines.join('\r\n') };
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var mail = compose();
    window.location.href = 'mailto:' + ADDRESS + '?subject=' + encodeURIComponent(mail.subject) +
      '&body=' + encodeURIComponent(mail.body);
    status.textContent = 'Your email app should open with the message ready. Press send there to reach us. If nothing opened, copy the message instead.';
  });

  document.getElementById('copy-message').addEventListener('click', function () {
    if (!form.reportValidity()) return;
    var mail = compose();
    var text = 'To: ' + ADDRESS + '\r\nSubject: ' + mail.subject + '\r\n\r\n' + mail.body;
    var failed = function () { status.textContent = 'Your browser blocked copying. Please email ' + ADDRESS + ' directly.'; };
    if (!navigator.clipboard) { failed(); return; }
    navigator.clipboard.writeText(text).then(function () {
      status.textContent = 'Copied. Paste it into an email to ' + ADDRESS + '.';
    }, failed);
  });
}());
