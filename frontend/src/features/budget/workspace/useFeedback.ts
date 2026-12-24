import { useState } from "react";

export function useFeedback() {
  const [notice, setNotice] = useState("");
  const [isError, setIsError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = (field: string) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  return {
    notice,
    setNotice,
    isError,
    setIsError,
    isSaving,
    setIsSaving,
    isLoadingMore,
    setIsLoadingMore,
    fieldErrors,
    setFieldErrors,
    clearFieldError,
  };
}

export type Feedback = ReturnType<typeof useFeedback>;
