function ItemsBanner({
  icon,
  title,
  description,
  className = "",
  children,
}) {
  const classes = ["empty-state", className].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      {icon != null && <span className="empty-state-icon">{icon}</span>}
      {title && <strong>{title}</strong>}
      {description && <p>{description}</p>}
      {children}
    </div>
  );
}

export default ItemsBanner;
