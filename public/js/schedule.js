// Lab 5 style interactivity for the booking page: DOM events, validation, and a dynamic calculation.
const MINUTES_PER_PATIENT = 10; // illustrative average consultation time

const dateForm = document.getElementById("dateForm");
const dateInput = document.getElementById("date");
const dateError = document.getElementById("dateError");
const onlyAvailable = document.getElementById("onlyAvailable");
const cards = document.querySelectorAll(".slot-card");

function pad(n) { return String(n).padStart(2, "0"); }
// 24-hour minutes-from-midnight -> "1:10 PM"
function to12h(total) {
  const h = Math.floor(total / 60) % 24;
  return (h % 12 || 12) + ":" + pad(total % 60) + " " + (h >= 12 ? "PM" : "AM");
}

// Dynamic feature: estimated start time = slot time + (patients already booked x 10 min)
cards.forEach(function (card) {
  const est = card.querySelector(".est-start");
  const booked = Number(card.dataset.booked);
  if (card.dataset.available === "0") { est.textContent = ""; return; }
  const parts = card.dataset.time.split(":");
  const total = Number(parts[0]) * 60 + Number(parts[1]) + booked * MINUTES_PER_PATIENT;
  est.textContent = "Estimated start: " + to12h(total);
});

// Event: filter slots when the checkbox changes
onlyAvailable.addEventListener("change", function () {
  cards.forEach(function (card) {
    const hide = onlyAvailable.checked && card.dataset.available === "0";
    card.parentElement.hidden = hide;
  });
});

// Client-side validation: the date must be inside the allowed range
function validateDate() {
  const v = dateInput.value;
  const ok = v !== "" && v >= dateInput.min && v <= dateInput.max;
  dateError.textContent = ok ? "" : "Choose a date from " + dateInput.min + " to " + dateInput.max + ".";
  dateInput.classList.toggle("is-invalid", !ok);
  return ok;
}
// Choosing a date reloads the slots for that date, so the date box and the slots always match
dateInput.addEventListener("change", function () {
  if (validateDate()) dateForm.submit();
});
dateForm.addEventListener("submit", function (event) {
  if (!validateDate()) event.preventDefault();
});
