import { useEffect } from "react";

export type RegisterCloseForm = (close: (() => boolean) | null) => void;

/** Going back closes the open form first. Return false when there is none. */
export function useCloseForm(
  register: RegisterCloseForm,
  close: () => boolean,
) {
  useEffect(() => {
    register(close);
    return () => register(null);
  });
}
