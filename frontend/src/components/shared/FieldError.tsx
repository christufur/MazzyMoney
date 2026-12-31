/** What is wrong with one field, directly under that field. */
export const FieldError = ({ message }: { message?: string }) =>
  message ? (
    <p role="alert" className="mt-1 text-sm text-negative">
      {message}
    </p>
  ) : null;
