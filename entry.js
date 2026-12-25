const inVillage = () => location.hash.split("?")[0] === "#/village";
const village = inVillage();
window.addEventListener("hashchange", () => {
  if (inVillage() !== village) location.reload();
});
if (village) import("./game/Game.jsx");
else import("./main.jsx");
