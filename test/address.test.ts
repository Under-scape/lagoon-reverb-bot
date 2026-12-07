import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicAddress } from "../src/address";

test("accepts only public addresses", () => {
    for (const address of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
        assert.equal(isPublicAddress(address), true, address);
    }
    for (const address of [
        "127.0.0.1", "10.1.2.3", "172.21.0.2", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
        "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "localhost",
    ]) {
        assert.equal(isPublicAddress(address), false, address);
    }
});
