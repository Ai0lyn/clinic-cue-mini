// Client-side validation (Lab 5 style). The server validates again, so this is only for faster feedback.
function showError(input, errorEl, message) {
  if (errorEl) errorEl.textContent = message;
  input.classList.toggle("is-invalid", Boolean(message));
  input.setAttribute("aria-invalid", message ? "true" : "false");
}

const registerForm = document.getElementById("registerForm");
if (registerForm) {
  const patientId = document.getElementById("patient_id");
  const fullName = document.getElementById("name");
  const password = document.getElementById("password");
  const idError = document.getElementById("patientIdError");
  const nameError = document.getElementById("nameError");
  const passError = document.getElementById("passwordError");

  function validatePatientId() {
    const v = patientId.value.trim();
    const ok = /^[A-Za-z0-9-]{4,20}$/.test(v);
    showError(patientId, idError, ok ? "" : "Patient ID: 4-20 letters, numbers or dashes.");
    return ok;
  }
  function validateName() {
    const v = fullName.value.trim();
    const ok = v.length >= 2 && v.length <= 60;
    showError(fullName, nameError, ok ? "" : "Name must be 2-60 characters.");
    return ok;
  }
  function validatePassword() {
    const ok = password.value.length >= 8;
    showError(password, passError, ok ? "" : "Password must be at least 8 characters.");
    return ok;
  }

  patientId.addEventListener("blur", validatePatientId);
  fullName.addEventListener("blur", validateName);
  password.addEventListener("blur", validatePassword);

  registerForm.addEventListener("submit", function (event) {
    const results = [validatePatientId(), validateName(), validatePassword()];
    if (results.includes(false)) event.preventDefault();
  });
}

const loginForm = document.getElementById("loginForm");
if (loginForm) {
  const id = document.getElementById("patient_id");
  const pw = document.getElementById("password");
  const idErr = document.getElementById("loginIdError");
  const pwErr = document.getElementById("loginPasswordError");
  function checkLogin() {
    const idOk = id.value.trim() !== "";
    const pwOk = pw.value !== "";
    showError(id, idErr, idOk ? "" : "Enter your Patient ID.");
    showError(pw, pwErr, pwOk ? "" : "Enter your password.");
    return idOk && pwOk;
  }
  id.addEventListener("blur", checkLogin);
  pw.addEventListener("blur", checkLogin);
  loginForm.addEventListener("submit", function (event) {
    if (!checkLogin()) event.preventDefault();
  });
}
