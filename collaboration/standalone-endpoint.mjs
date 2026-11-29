import { BlockList, isIP } from 'node:net';
import { isLocalAddress, serviceOrigin } from '../lib/collaboration-address.ts';

// An invitation needs a host address. Exclude unspecified, multicast and reserved ranges.
const unusableOrigins = new BlockList();
unusableOrigins.addSubnet('0.0.0.0', 8);
unusableOrigins.addSubnet('224.0.0.0', 3);
unusableOrigins.addAddress('::', 'ipv6');
unusableOrigins.addSubnet('ff00::', 8, 'ipv6');

export function standaloneEndpoint(cfg) {
  const origin = serviceOrigin(cfg.publicUrl, 'remote');
  const url = new URL(origin);
  const address = url.hostname.replace(/^\[|\]$/g, '');
  const http = url.protocol === 'http:';
  const privateUrl = isLocalAddress(address);
  const direct = http || Boolean(cfg.certFile);
  const host = cfg.listenHost ?? (direct && privateUrl && address !== 'localhost' ? address : '127.0.0.1');
  const port = cfg.listenPort ?? (direct ? Number(url.port || (http ? 80 : 443)) : 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof host !== 'string'
      || !isLocalAddress(host) || (!isIP(host) && host !== 'localhost')) {
    throw new Error('Choose a loopback or private listenHost and a valid listenPort.');
  }
  if (http && !privateUrl) {
    if (cfg.trustedHttp !== true || !cfg.listenHost) {
      throw new Error('An external HTTP publicUrl requires trustedHttp: true and an explicit loopback or private listenHost.');
    }
    const family = isIP(address);
    if (family && unusableOrigins.check(address, family === 4 ? 'ipv4' : 'ipv6')) {
      throw new Error('Choose a unicast IP address for the HTTP publicUrl.');
    }
  }
  if (Boolean(cfg.certFile) !== Boolean(cfg.keyFile) || (http && cfg.certFile)) {
    throw new Error('For direct HTTPS supply both certFile and keyFile. For proxy TLS omit both.');
  }
  if (!http && !cfg.certFile && !['127.0.0.1', '::1'].includes(host)) {
    throw new Error('The HTTPS reverse proxy must connect to a loopback listener.');
  }
  return { origin, host, port };
}
