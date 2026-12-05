function GenericInput({ type = "text", ...inputProps }) {
  return <input type={type} {...inputProps} />;
}

export default GenericInput;
