// Sends the contact form without leaving the page. If this doesn't run, the form still submits normally.
(function () {
  'use strict';
  var ADDRESS = 'info@sysreaperlabs.com';
  var form = document.getElementById('contact-form');
  var status = document.getElementById('form-status');
  if (!form || !window.fetch) return;
  var button = form.querySelector('button[type=submit]');

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Sending your message…';
    fetch(form.action, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams(new FormData(form))
    }).then(function (response) {
      return response.json();
    }).then(function (result) {
      if (!result.ok) throw new Error(result.error);
      form.reset();
      status.textContent = 'Message sent. We’ll reply to the email address you gave.';
    }).catch(function (error) {
      var known = error instanceof TypeError || error instanceof SyntaxError ? '' : error.message;
      status.textContent = (known || 'We couldn’t send your message.') +
        ' Your text is still here. You can also email ' + ADDRESS + '.';
    }).then(function () { button.disabled = false; });
  });
}());
