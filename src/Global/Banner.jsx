function Banner({ message, variant = "error", className = "" }) {
  if (!message) return null;

  const classes = ["form-message", `is-${variant}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <p className={classes} role={variant === "error" ? "alert" : "status"}>
      {message}
    </p>
  );
}

export default Banner;
