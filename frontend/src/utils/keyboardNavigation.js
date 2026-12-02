export function handleFormEnter(event) {
  if (event.key !== "Enter") return;
  const control = event.target;
  if (control.tagName === "TEXTAREA") return;
  if (control.tagName === "SELECT") return;
  event.preventDefault();

  if (typeof control.reportValidity === "function" && !control.reportValidity()) {
    control.focus();
    return;
  }

  const form = control.form;
  if (!form) return;
  const controls = Array.from(form.querySelectorAll("input, select, textarea, button"))
    .filter((item) => !item.disabled && !item.hidden && item.type !== "hidden" && item.readOnly !== true);
  const index = controls.indexOf(control);
  const next = controls[index + 1];
  if (next && next.tagName !== "BUTTON") next.focus();
  else form.querySelector("button[type='submit']")?.focus();
}
