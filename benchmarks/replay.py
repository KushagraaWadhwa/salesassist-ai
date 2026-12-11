"""Replay approved retrieval cases; report quality and warm-request latency with provenance."""
import argparse
import json
import math
import statistics
import time
import urllib.error
import urllib.request
from pathlib import Path

def percentile(values, fraction):
    if not values: return None
    ordered=sorted(values)
    return round(ordered[min(len(ordered)-1, max(0, math.ceil(len(ordered)*fraction)-1))],2)

def request(url, token, payload=None, timeout=60):
    data=None if payload is None else json.dumps(payload).encode()
    headers={"Authorization":"Bearer "+token}
    if data is not None: headers["Content-Type"]="application/json"
    req=urllib.request.Request(url,data=data,headers=headers,method="GET" if data is None else "POST")
    with urllib.request.urlopen(req,timeout=timeout) as response: return json.loads(response.read())

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("dataset",type=Path)
    parser.add_argument("--url",default="http://127.0.0.1:8000/api/answer")
    parser.add_argument("--health-url",default="http://127.0.0.1:8000/api/health")
    parser.add_argument("--token",required=True)
    parser.add_argument("--warmup",type=int,default=1,help="unmeasured requests to exclude from latency")
    args=parser.parse_args()
    cases=[json.loads(line) for line in args.dataset.read_text(encoding="utf-8").splitlines() if line.strip() and not line.lstrip().startswith("#")]
    if not cases: raise SystemExit("dataset has no cases")
    health=request(args.health_url,args.token)
    for _ in range(max(0,args.warmup)):
        request(args.url,args.token,{"question":cases[0]["question"]})
    elapsed=[]; stages={}; expected_term_hits=0; term_cases=0; retrieval_recall=[]; citation_support=[]; support_flags=[]; errors=[]; records=[]
    for case in cases:
        start=time.perf_counter()
        try: result=request(args.url,args.token,{"question":case["question"]})
        except (urllib.error.URLError,TimeoutError,ValueError) as exc:
            errors.append({"id":case.get("id"),"error":str(exc)}); continue
        elapsed.append((time.perf_counter()-start)*1000)
        output=result.get("answer","").lower()
        expected=case.get("expected_terms",[])
        if expected:
            term_cases+=1
            expected_term_hits+=sum(term.lower() in output for term in expected)/len(expected)
        sources=case.get("expected_sources",[])
        if sources:
            wanted={(s["filename"],int(s["page"])) for s in sources}
            candidates={(s.get("filename"),int(s.get("page",-1))) for s in result.get("retrieval",{}).get("candidate_sources",[])}
            cited={(s.get("filename"),int(s.get("page",-1))) for s in result.get("citations",[])}
            retrieval_recall.append(len(wanted&candidates)/max(1,len(wanted)))
            citation_support.append(len(wanted&cited)/max(1,len(wanted)))
        support_flags.append(int(not result.get("abstained",True)))
        for stage,value in result.get("timings_ms",{}).items(): stages.setdefault(stage,[]).append(value)
        records.append({"id":case.get("id"),"intent":result.get("retrieval",{}).get("intent"),"reranker":result.get("retrieval",{}).get("reranker"),"graph_expansions":result.get("retrieval",{}).get("graph_expansions",0),"corrective_passes":result.get("retrieval",{}).get("corrective_passes",0),"abstained":result.get("abstained"),"support_score":result.get("retrieval",{}).get("support_score")})
    count=len(elapsed)
    report={
      "environment":{"api":args.url,"service":health,"dataset":str(args.dataset),"dataset_count":len(cases),"measured_count":count,"warmup_requests":max(0,args.warmup),"synthesis_mode":health.get("synthesis")},
      "latency_ms":{"end_to_end_p50":percentile(elapsed,.50),"end_to_end_p95":percentile(elapsed,.95),"stage_percentiles":{"stage_counts":{k:len(v) for k,v in stages.items()},**{k:{"p50":percentile(v,.50),"p95":percentile(v,.95)} for k,v in stages.items()}}},
      "quality":{"expected_term_recall":round(expected_term_hits/max(1,term_cases),3) if term_cases else None,"retrieval_recall_at_5":round(statistics.mean(retrieval_recall),3) if retrieval_recall else None,"citation_support_rate":round(statistics.mean(citation_support),3) if citation_support else None,"supported_answer_rate":round(statistics.mean(support_flags),3) if support_flags else None},
      "cases":records,"errors":errors}
    print(json.dumps(report,indent=2))
if __name__=="__main__": main()
