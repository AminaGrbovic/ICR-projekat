
export default (...roles) => (req, res, next) => {
  if (!req.auth) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }
  if (!roles.includes(req.auth.role)) {
    return res.status(403).json({ message: "Nemate dozvolu za ovu radnju." });
  }
  return next();
};
