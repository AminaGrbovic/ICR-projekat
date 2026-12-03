
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="password-input-wrap">
      <input
        {...props}
        type={visible ? "text" : "password"}
      />

      <button
        type="button"
        className="password-toggle"
        data-password-toggle
        aria-label={
          visible ? "Sakrij lozinku" : "Prikaži lozinku"
        }
        title={
          visible ? "Sakrij lozinku" : "Prikaži lozinku"
        }
        onClick={() => setVisible((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.stopPropagation();
          }
        }}
      >
        {visible ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </span>
  );
}
