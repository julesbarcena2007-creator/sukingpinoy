function GenericButton({
  children,
  variant = "primary",
  className = "",
  type = "button",
  ...buttonProps
}) {
  const classes = ["button", `button-${variant}`, className]
    .filter(Boolean)
    .join(" ");

  return (
    <button className={classes} type={type} {...buttonProps}>
      {children}
    </button>
  );
}

export default GenericButton;
