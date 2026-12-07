import { BlockList, isIP } from "node:net";

const privateIpv4 = new BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
    ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
    ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) { privateIpv4.addSubnet(network, prefix, "ipv4"); }

// For IPv6 it is safer to list what is public, then take out what leads elsewhere.
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
const specialIpv6 = new BlockList();
specialIpv6.addSubnet("2001::", 32, "ipv6");
specialIpv6.addSubnet("2001:db8::", 32, "ipv6");
specialIpv6.addSubnet("2002::", 16, "ipv6");

/** Whether an IP address belongs to the public internet. */
export function isPublicAddress(address: string): boolean {
    switch (isIP(address)) {
        case 4: return !privateIpv4.check(address, "ipv4");
        case 6: return globalIpv6.check(address, "ipv6") && !specialIpv6.check(address, "ipv6");
        default: return false;
    }
}
