module.exports = (data, action) => {
  if (action === "install") data.pinball.installs++;
  if (action === "dau") data.pinball.dau++;
  if (action === "mau") data.pinball.mau++;
  if (action === "iap") data.pinball.iap += 5;
};
