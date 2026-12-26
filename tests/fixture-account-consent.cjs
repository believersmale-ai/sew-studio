// Test-only authenticated synthetic consent records. No real account or provider.
const {createHash}=require("node:crypto");
const versions={terms:"2026-12-26.1",privacy:"2026-12-26.1",ai:"cloudflare-local-2026-12-26.1"};
function accountConsentFixture(user,{adult=true,standing=false,design=false,revision="11111111-1111-4111-8111-111111111111"}={}){
 const eligibleRole=["madam","staff","trainer"].includes(user.role),adultEligible=eligibleRole&&adult,choices={aiText:adultEligible&&standing,aiDesign:adultEligible&&design,cloudAudio:adultEligible&&standing,automaticTurns:adultEligible&&standing,privateMemory:false};
 return {scope:createHash("sha256").update("account-ai-consent:"+user.id+":"+user.shopId).digest("hex"),versions,record:{revision,termsVersion:versions.terms,privacyVersion:versions.privacy,aiVersion:versions.ai,adultConfirmed:adult,choices,recordedAt:new Date().toISOString()},policiesCurrent:true,aiCurrent:true,adultEligible,choices,eligibleRole};
}
module.exports={accountConsentFixture};
