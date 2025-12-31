module.exports = {
  atlas(d, type) {
    if (type === "client") d.products.atlas.clients++;
    if (type === "lead") d.products.atlas.leads++;
    if (type === "revenue") d.products.atlas.revenue += 1000;
  },
  pinball(d, action) {
    if (action === "install") d.products.pinball.installs++;
    if (action === "dau") d.products.pinball.dau++;
    if (action === "mau") d.products.pinball.mau++;
    if (action === "iap") d.products.pinball.iap += 5;
  }
};
