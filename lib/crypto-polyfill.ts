// A böngésző a crypto.randomUUID és a crypto.subtle funkciót csak „biztonságos” oldalon (https vagy localhost) adja.
// A szervert a hálózatról sima http-n, IP-címmel érjük el (pl. http://192.168.11.14:8460), ezért ezeket az oldal
// betöltésekor pótoljuk: UUID a crypto.getRandomValues-ból (ez http-n is elérhető), SHA-256 saját megvalósítással.
export const cryptoPolyfillScript = `(function(){var c=window.crypto;if(!c||!c.getRandomValues)return;
if(typeof c.randomUUID!=='function'){c.randomUUID=function(){var b=c.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h='';for(var i=0;i<16;i++)h+=(b[i]+256).toString(16).slice(1);return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)}}
if(!c.subtle){var K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];
function sha256(d){var l=d.length,n=((l+9+63)>>6)<<6,m=new Uint8Array(n);m.set(d);m[l]=128;var bl=l*8;for(var i=0;i<8;i++)m[n-1-i]=Math.floor(bl/Math.pow(2,8*i))&255;
var H=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],w=new Array(64);
for(var o=0;o<n;o+=64){for(var t=0;t<16;t++)w[t]=(m[o+4*t]<<24)|(m[o+4*t+1]<<16)|(m[o+4*t+2]<<8)|m[o+4*t+3];
for(t=16;t<64;t++){var x=w[t-15],y=w[t-2],s0=((x>>>7)|(x<<25))^((x>>>18)|(x<<14))^(x>>>3),s1=((y>>>17)|(y<<15))^((y>>>19)|(y<<13))^(y>>>10);w[t]=(w[t-16]+s0+w[t-7]+s1)|0}
var a=H[0],b=H[1],cc=H[2],dd=H[3],e=H[4],f=H[5],g=H[6],h=H[7];
for(t=0;t<64;t++){var S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7)),ch=(e&f)^(~e&g),t1=(h+S1+ch+K[t]+w[t])|0,S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10)),mj=(a&b)^(a&cc)^(b&cc),t2=(S0+mj)|0;h=g;g=f;f=e;e=(dd+t1)|0;dd=cc;cc=b;b=a;a=(t1+t2)|0}
H[0]=(H[0]+a)|0;H[1]=(H[1]+b)|0;H[2]=(H[2]+cc)|0;H[3]=(H[3]+dd)|0;H[4]=(H[4]+e)|0;H[5]=(H[5]+f)|0;H[6]=(H[6]+g)|0;H[7]=(H[7]+h)|0}
var out=new Uint8Array(32);for(i=0;i<8;i++){out[4*i]=H[i]>>>24;out[4*i+1]=(H[i]>>>16)&255;out[4*i+2]=(H[i]>>>8)&255;out[4*i+3]=H[i]&255}return out.buffer}
var subtle={digest:function(alg,data){var name=(typeof alg==='string'?alg:alg&&alg.name||'').toUpperCase();if(name!=='SHA-256')return Promise.reject(new Error('Csak SHA-256 támogatott.'));
var u=data instanceof ArrayBuffer?new Uint8Array(data):new Uint8Array(data.buffer,data.byteOffset,data.byteLength);return Promise.resolve(sha256(u))}};
try{Object.defineProperty(c,'subtle',{value:subtle,configurable:true})}catch(_){}}})();`;
