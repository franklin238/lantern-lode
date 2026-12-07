// Where the game lives on gno.land. PKG_PATH is set once the realm is deployed.
export const CONFIG = {
  chainId: "onyx-1",
  chainName: "Gno.land Onyx testnet",
  rpc: "https://rpc.onyx.testnets.gno.land:443",
  gnoweb: "https://onyx.testnets.gno.land",
  pkgPath: "gno.land/r/g1uepjxe025jhquq7laee2qvnrp2kv2mp7uwc6ml/lode",
  gasWanted: 30_000_000, // a run uses about 10M; fee floor is 1 ugnot per 1,000 gas
  gasFee: "30000ugnot",
};
